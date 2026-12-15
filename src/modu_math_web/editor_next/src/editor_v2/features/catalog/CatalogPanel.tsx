import { useMemo, useState } from "react";
import type { ProblemSummary } from "../../../api/editorApi";

const PAGE_SIZE = 40;

export interface CatalogPanelProps {
  problems: ProblemSummary[];
  loading: boolean;
  error: string;
  activeProblemId: string | null;
  recentProblemIds: string[];
  onSelectProblem: (problemId: string) => void;
  onRefresh: () => void;
}

export function CatalogPanel({
  problems,
  loading,
  error,
  activeProblemId,
  recentProblemIds,
  onSelectProblem,
  onRefresh,
}: CatalogPanelProps) {
  const [query, setQuery] = useState("");
  const [languageFilter, setLanguageFilter] = useState<"all" | "ko" | "uk">("all");
  const [onlyBuilt, setOnlyBuilt] = useState(false);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return problems.filter((item) => {
      if (languageFilter !== "all" && (item.language ?? "ko") !== languageFilter) {
        return false;
      }
      if (onlyBuilt && !item.has_renderer) {
        return false;
      }
      if (!q) return true;
      return (
        item.problem_id.toLowerCase().includes(q) ||
        item.path.toLowerCase().includes(q) ||
        (item.canonical_problem_id ?? "").toLowerCase().includes(q)
      );
    });
  }, [problems, query, languageFilter, onlyBuilt]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  return (
    <div data-testid="v2-catalog-panel">
      <div className="v2-field">
        <input
          type="search"
          className="v2-input"
          placeholder="문제 ID / 경로 검색..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
          data-testid="v2-catalog-search"
        />
      </div>

      <div className="v2-row" style={{ marginBottom: 8 }}>
        <select
          className="v2-select"
          value={languageFilter}
          onChange={(e) => {
            setLanguageFilter(e.target.value as "all" | "ko" | "uk");
            setPage(1);
          }}
          aria-label="언어 필터"
        >
          <option value="all">전체 언어</option>
          <option value="ko">한국어 (ko)</option>
          <option value="uk">우크라이나어 (uk)</option>
        </select>
        <button type="button" className="v2-btn" onClick={onRefresh} disabled={loading}>
          새로고침
        </button>
      </div>

      <label className="v2-row" style={{ fontSize: "0.78rem", marginBottom: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={onlyBuilt}
          onChange={(e) => {
            setOnlyBuilt(e.target.checked);
            setPage(1);
          }}
        />
        <span>렌더러 빌드 완료만 보기</span>
      </label>

      {error ? <div className="v2-alert v2-alert-danger">{error}</div> : null}

      {recentProblemIds.length > 0 ? (
        <div>
          <div className="v2-section-title">최근 작업</div>
          <div className="v2-row" style={{ flexWrap: "wrap", marginBottom: 8 }}>
            {recentProblemIds.slice(0, 6).map((id) => (
              <button
                key={id}
                type="button"
                className={`v2-btn ${activeProblemId === id ? "v2-btn-active" : ""}`}
                style={{ height: 26, fontSize: "0.74rem" }}
                onClick={() => onSelectProblem(id)}
              >
                {id}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="v2-section-title">
        문항 목록 ({filtered.length.toLocaleString()}건)
      </div>

      {loading ? (
        <div className="v2-empty">문항 목록을 불러오는 중...</div>
      ) : visibleItems.length === 0 ? (
        <div className="v2-empty">조건에 맞는 문항이 없습니다.</div>
      ) : (
        <div>
          {visibleItems.map((item) => {
            const active = item.problem_id === activeProblemId;
            return (
              <button
                key={item.problem_id}
                type="button"
                className={`v2-list-item ${active ? "v2-list-item-active" : ""}`}
                onClick={() => onSelectProblem(item.problem_id)}
                data-testid={`v2-catalog-item-${item.problem_id}`}
              >
                <div className="v2-row" style={{ justifyContent: "space-between", width: "100%" }}>
                  <strong style={{ fontSize: "0.82rem" }}>{item.problem_id}</strong>
                  <span className="v2-badge">{item.language ?? "ko"}</span>
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--v2-text-muted)" }}>
                  {item.has_renderer ? "빌드됨" : "미빌드"}
                  {item.has_input_png ? " · 원본 있음" : ""}
                  {item.has_dsl ? " · DSL" : ""}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="v2-row" style={{ justifyContent: "space-between", marginTop: 10 }}>
          <button
            type="button"
            className="v2-btn"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            이전
          </button>
          <span style={{ fontSize: "0.76rem", color: "var(--v2-text-muted)" }}>
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            className="v2-btn"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            다음
          </button>
        </div>
      ) : null}
    </div>
  );
}
