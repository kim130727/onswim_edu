import { LanguageComparison } from "@modu/student-renderer";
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
}

interface ProblemTreeNode {
  name: string;
  path: string;
  folders: Map<string, ProblemTreeNode>;
  problems: ProblemSummary[];
}

function matchesReviewFilter(review: ReviewSummary | undefined, reviewFilter: string): boolean {
  if (reviewFilter === "all") return true;
  if (!review) return reviewFilter === "unreviewed";
  if (reviewFilter === "fixed") return review.workflow_status === "fixed_pending_deploy";
  if (reviewFilter === "approved") return review.workflow_status === "approved";
  if (reviewFilter === "fail") return review.workflow_status !== "fixed_pending_deploy" && review.workflow_status !== "approved" && review.fail > 0;
  if (reviewFilter === "improve") return review.workflow_status !== "fixed_pending_deploy" && review.workflow_status !== "approved" && review.improve > 0;
  if (reviewFilter === "pass") return review.workflow_status !== "fixed_pending_deploy" && review.workflow_status !== "approved" && review.pass > 0 && review.fail === 0 && review.improve === 0;
  if (reviewFilter === "pending") return review.pending > 0;
  return review.fail + review.improve + review.pass === 0 && review.workflow_status !== "fixed_pending_deploy" && review.workflow_status !== "approved";
}

export function ProblemList({ selectedProblemId, language, onOpenProblem, onPrefetchProblem, onLanguageChange,
  reviewVersion, reviewSummaries, onReviewAdmin, onReviewsLoaded, onOpenProblemReview, studioCatalog }: ProblemListProps) {
  const ui = useUi();
  const [problems, setProblems] = useState<ProblemSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [reviews, setReviews] = useState<Record<string, ReviewSummary>>();
  const [reviewFilter, setReviewFilter] = useState("all");
  const [reviewError, setReviewError] = useState(false);

  useEffect(() => {
    if (reviewSummaries) setReviews(reviewSummaries);
  }, [reviewSummaries]);

  useEffect(() => {
    if (reviewVersion === undefined) return;
    let cancelled = false;
    void loadReviewSummary().then((data) => {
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
    });
    return () => { cancelled = true; };
  }, [reviewVersion, onReviewAdmin]);

  useEffect(() => {
    let canceled = false;
    let refreshing = false;
    setLoading(true);
    const refresh = (initial = false) => {
      if (refreshing || (!initial && document.hidden)) return;
      refreshing = true;
      void listProblems()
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
    const interval = trialMode() ? window.setInterval(refreshVisible, 30_000) : undefined;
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

  const languageProblems = useMemo(() => problems.filter((problem) => problem.language === language), [language, problems]);
  const selectedProblem = useMemo(() => problems.find((problem) => problem.problem_id === selectedProblemId) ?? null, [problems, selectedProblemId]);
  const reviewCounts = useMemo(() => {
    const counts = {
      all: languageProblems.length,
      fail: 0,
      improve: 0,
      fixed: 0,
      pass: 0,
      approved: 0,
      unreviewed: 0,
    };
    if (!reviews) return counts;
    for (const problem of languageProblems) {
      const review = reviews[problem.problem_id];
      if (matchesReviewFilter(review, "fail")) counts.fail += 1;
      if (matchesReviewFilter(review, "improve")) counts.improve += 1;
      if (matchesReviewFilter(review, "fixed")) counts.fixed += 1;
      if (matchesReviewFilter(review, "pass")) counts.pass += 1;
      if (matchesReviewFilter(review, "approved")) counts.approved += 1;
      if (matchesReviewFilter(review, "unreviewed")) counts.unreviewed += 1;
    }
    return counts;
  }, [languageProblems, reviews]);

  const filteredProblems = useMemo(() => {
    const normalizedQuery = normalizeSearch(query);
    return languageProblems.filter((problem) => {
      if (normalizedQuery && !problemMatches(problem, normalizedQuery)) return false;
      if (!reviews || reviewFilter === "all") return true;
      return matchesReviewFilter(reviews[problem.problem_id], reviewFilter);
    });
  }, [query, languageProblems, reviews, reviewFilter]);

  const tree = useMemo(() => buildProblemTree(filteredProblems), [filteredProblems]);
  const searching = query.trim().length > 0 || (Boolean(reviews) && reviewFilter !== "all");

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
        <div className="problem-count">
          {filteredProblems.length} / {languageProblems.length}{ui("개")}</div>
      </div>
      {reviews && (
        <div className="review-filter-chips" role="group" aria-label={ui("검토 신호등 필터")}>
          <button type="button" className={`review-filter-chip${reviewFilter === "all" ? " is-active" : ""}`} onClick={() => setReviewFilter("all")}>{ui("전체 ")}<span className="review-filter-count">{reviewCounts.all}</span></button>
          <button type="button" className={`review-filter-chip${reviewFilter === "fail" ? " is-active" : ""}`} onClick={() => setReviewFilter("fail")}><i className="review-filter-dot is-red" />{ui("불량 ")}<span className="review-filter-count">{reviewCounts.fail}</span></button>
          <button type="button" className={`review-filter-chip${reviewFilter === "improve" ? " is-active" : ""}`} onClick={() => setReviewFilter("improve")}><i className="review-filter-dot is-yellow" />{ui("개선 ")}<span className="review-filter-count">{reviewCounts.improve}</span></button>
          <button type="button" className={`review-filter-chip${reviewFilter === "fixed" ? " is-active" : ""}`} onClick={() => setReviewFilter("fixed")}><i className="review-filter-dot is-blue" />{ui("수정완료 ")}<span className="review-filter-count">{reviewCounts.fixed}</span></button>
          <button type="button" className={`review-filter-chip${reviewFilter === "pass" ? " is-active" : ""}`} onClick={() => setReviewFilter("pass")}><i className="review-filter-dot is-green" />{ui("합격 ")}<span className="review-filter-count">{reviewCounts.pass}</span></button>
          <button type="button" className={`review-filter-chip${reviewFilter === "approved" ? " is-active" : ""}`} onClick={() => setReviewFilter("approved")}><i className="review-filter-dot is-approved" />{ui("확정 ")}<span className="review-filter-count">{reviewCounts.approved}</span></button>
          <button type="button" className={`review-filter-chip${reviewFilter === "unreviewed" ? " is-active" : ""}`} onClick={() => setReviewFilter("unreviewed")}>{ui("미검토 ")}<span className="review-filter-count">{reviewCounts.unreviewed}</span></button>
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
  const folders = Array.from(node.folders.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const files = [...node.problems].sort((a, b) => problemFileName(a).localeCompare(problemFileName(b), "ko"));

  return (
    <ul className="problem-tree-list">
      {folders.map((folder) => {
        const isCollapsed = !searching && collapsed.has(folder.path);
        return (
          <li className="problem-tree-item" key={folder.path}>
            <button type="button" className="problem-folder-row" onClick={() => onToggleFolder(folder.path)}>
              <span className="problem-chevron">{isCollapsed ? "▸" : "▾"}</span>
              <span className="problem-folder-name">{folder.name}</span>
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
        const summary = reviews?.[problem.problem_id];
        const wf = summary?.workflow_status;
        const lightState = wf === "approved"
          ? "approved"
          : wf === "fixed_pending_deploy"
            ? "blue"
            : !summary
              ? "none"
              : summary.fail > 0
                ? "red"
                : summary.improve > 0
                  ? "yellow"
                  : summary.pass > 0
                    ? "green"
                    : "none";
        const wfLabel = wf === "approved" ? ui(" · 최종 확정") : wf === "fixed_pending_deploy" ? ui(" · 수정 완료(재배포 대기)") : "";
        const lightTitle = summary
          ? `검토 투표: 불량 ${summary.fail} · 개선 ${summary.improve} · 합격 ${summary.pass}${wfLabel}`
          : ui("미검토");
        const hasVotes = Boolean(summary && (summary.fail + summary.improve + summary.pass > 0));
        return (
          <li className="problem-tree-item" key={problem.problem_id}>
            <div className="problem-file-row-wrap">
              <button
                type="button"
                className={problem.problem_id === selectedProblemId ? "problem-file-row active" : "problem-file-row"}
                style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 6 }}
                title={`${problemTitle(problem)} (${lightTitle})`}
                onClick={() => onOpenProblem(problem.problem_id)}
                onPointerEnter={() => onPrefetchProblem?.(problem.problem_id)}
                onFocus={() => onPrefetchProblem?.(problem.problem_id)}
              >
                <span
                  className={`problem-traffic-dot is-${lightState}`}
                  aria-label={lightTitle}
                  title={lightTitle}
                />
                <span className="problem-file-name">{problemDisplayName(problem)}</span>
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

function buildProblemTree(problems: ProblemSummary[]): ProblemTreeNode {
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

function problemFolderParts(problem: ProblemSummary): string[] {
  const rawPath = problem.path || folderPathFromProblemId(problem.problem_id);
  const parts = rawPath.replace(/\\/g, "/").replace(/^\/+/, "").split("/").filter(Boolean);
  if (parts[0] === "problems" && problemLanguages.includes(parts[1] as ProblemLanguage)) parts.splice(0, 2);
  return parts.at(-1)?.endsWith(".dsl.py") ? parts.slice(0, -1) : parts;
}

function problemFileName(problem: ProblemSummary): string {
  const parts = problem.problem_id.replace(/\\/g, "/").split("/").filter(Boolean);
  const last = parts[parts.length - 1] || problem.problem_id;
  return last.endsWith(".dsl.py") ? last : `${last}.dsl.py`;
}

function problemDisplayName(problem: ProblemSummary): string {
  return problemFileName(problem).replace(/\.dsl\.py$/, "");
}

function problemTitle(problem: ProblemSummary): string {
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
