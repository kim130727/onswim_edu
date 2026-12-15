import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCachedSourceBlobUrl,
  importStudioSources,
  loadSourceBlobUrl,
  loadStudioSources,
  loadStudioSourceStats,
  type StudioSourceItem,
  type StudioSourceStats,
  type StudioSourceStatus,
} from "../api/sourceApi";
import "./source-authoring.css";

const STATUS_LABELS: Record<Exclude<StudioSourceStatus, "all">, string> = {
  unwritten: "미작성",
  unreviewed: "미검토",
  needs_fix: "수정",
  done: "완료",
};

const FILTER_OPTIONS: ReadonlyArray<{ key: StudioSourceStatus; label: string }> = [
  { key: "all", label: "전체" },
  { key: "unwritten", label: "미작성" },
  { key: "unreviewed", label: "미검토" },
  { key: "needs_fix", label: "수정" },
  { key: "done", label: "완료" },
];

function LazySourceThumbnail({ url, alt }: { url: string; alt: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(() => getCachedSourceBlobUrl(url));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const cached = getCachedSourceBlobUrl(url);
    if (cached) {
      setBlobUrl(cached);
      setVisible(true);
      return;
    }
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [url]);

  useEffect(() => {
    if (!visible || !url) return;
    const cached = getCachedSourceBlobUrl(url);
    if (cached) {
      setBlobUrl(cached);
      return;
    }
    const controller = new AbortController();
    setFailed(false);
    void loadSourceBlobUrl(url, controller.signal)
      .then((nextUrl) => {
        if (!controller.signal.aborted) setBlobUrl(nextUrl);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [url, visible]);

  return (
    <div className="studio-source-thumb" ref={containerRef}>
      {blobUrl ? <img src={blobUrl} alt={alt} loading="lazy" /> : <span>{failed ? "오류" : "…"}</span>}
    </div>
  );
}

export function StudioSourceExplorer({
  selectedSourceId,
  language,
  isAdmin,
  refreshVersion = 0,
  onSelectSource,
}: {
  selectedSourceId: number | null;
  language: string;
  isAdmin: boolean;
  refreshVersion?: number;
  onSelectSource: (source: StudioSourceItem) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<StudioSourceStatus>("all");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [items, setItems] = useState<StudioSourceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [stats, setStats] = useState<StudioSourceStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Small web import state (admin only)
  const [importOpen, setImportOpen] = useState(false);
  const [importGrade, setImportGrade] = useState("");
  const [importSemester, setImportSemester] = useState("");
  const [importUnit, setImportUnit] = useState("");
  const [importPolicy, setImportPolicy] = useState<"auto" | "lossless" | "lossy">("auto");
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [localRefresh, setLocalRefresh] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudioSourceStats({ language }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setStats(data);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [language, refreshVersion, localRefresh]);

  const fetchPage = useCallback(
    (targetPage: number, append: boolean, signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      return loadStudioSources(
        {
          status: statusFilter,
          language,
          grade: gradeFilter.trim() || undefined,
          q: debouncedQuery.trim() || undefined,
          page: targetPage,
          page_size: 30,
        },
        signal,
      )
        .then((res) => {
          if (signal?.aborted) return;
          setItems((prev) => (append ? [...prev, ...res.items] : res.items));
          setTotal(res.total);
          setPage(res.page);
          setHasNext(res.has_next);
        })
        .catch((reason) => {
          if (!signal?.aborted) setError(String(reason));
        })
        .finally(() => {
          if (!signal?.aborted) setLoading(false);
        });
    },
    [debouncedQuery, gradeFilter, language, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchPage(1, false, controller.signal);
    return () => controller.abort();
  }, [fetchPage, refreshVersion, localRefresh]);

  const handleImportFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || importing) return;
    const files = Array.from(fileList);
    setImporting(true);
    setImportMessage("");
    setError("");
    try {
      const result = await importStudioSources(files, {
        subject: "수학",
        grade: importGrade.trim(),
        semester: importSemester.trim(),
        unit: importUnit.trim(),
        language,
        policy: importPolicy,
      });
      setImportMessage(
        `등록 ${result.summary.created}건 · 중복 제외 ${result.summary.duplicates}건 · 실패 ${result.summary.failed}건`,
      );
      setLocalRefresh((v) => v + 1);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="studio-source-explorer" aria-label="원본 이미지 문항 탐색기">
      {stats && (
        <>
          <div className="studio-source-stats" role="group" aria-label="제작 상태 현황">
            {(["unwritten", "unreviewed", "needs_fix", "done"] as const).map((key) => (
              <button
                key={key}
                type="button"
                className={`studio-source-stat-pill${statusFilter === key ? " is-active" : ""}`}
                onClick={() => setStatusFilter((cur) => (cur === key ? "all" : key))}
              >
                <span>{STATUS_LABELS[key]}</span>
                <strong>{stats.counts[key].toLocaleString()}</strong>
              </button>
            ))}
          </div>
          <div className="studio-source-progress-meta">
            <span>전체 {stats.total.toLocaleString()}문항</span>
            <span>제작률 {stats.authored_rate}% · 완료율 {stats.done_rate}%</span>
          </div>
        </>
      )}

      <div className="studio-source-filters">
        <div className="studio-source-search-row">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="제목·단원·문항 ID 검색"
            aria-label="원본 문항 검색"
          />
          <input
            type="text"
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            placeholder="학년"
            style={{ maxWidth: 76 }}
            aria-label="학년 필터"
          />
        </div>
        <div className="studio-source-filter-chips">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={`studio-source-chip${statusFilter === opt.key ? " is-active" : ""}`}
              onClick={() => setStatusFilter(opt.key)}
            >
              {opt.label}
            </button>
          ))}
          {isAdmin && (
            <button
              type="button"
              className={`studio-source-chip${importOpen ? " is-active" : ""}`}
              onClick={() => setImportOpen((v) => !v)}
            >
              + 이미지 등록
            </button>
          )}
        </div>
      </div>

      {isAdmin && importOpen && (
        <div className="studio-source-import-box">
          <strong>원본 이미지 소량 등록 (최대 50장)</strong>
          <div className="studio-source-import-grid">
            <input value={importGrade} onChange={(e) => setImportGrade(e.target.value)} placeholder="학년 (예: 초등 3학년)" />
            <input value={importSemester} onChange={(e) => setImportSemester(e.target.value)} placeholder="학기 (예: 1학기)" />
            <input value={importUnit} onChange={(e) => setImportUnit(e.target.value)} placeholder="단원" />
            <select value={importPolicy} onChange={(e) => setImportPolicy(e.target.value as "auto" | "lossless" | "lossy")}>
              <option value="auto">자동 (무손실 우선)</option>
              <option value="lossless">항상 무손실</option>
              <option value="lossy">고화질 압축</option>
            </select>
          </div>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            disabled={importing}
            onChange={(e) => {
              void handleImportFiles(e.target.files);
              e.currentTarget.value = "";
            }}
          />
          {importing && <span role="status">WebP 변환 및 업로드 중…</span>}
          {importMessage && <span role="status">{importMessage}</span>}
        </div>
      )}

      {error && <p role="alert" style={{ fontSize: 12, color: "#b91c1c", margin: 0 }}>{error}</p>}

      <div className="studio-source-list">
        {!loading && items.length === 0 && (
          <p style={{ fontSize: 12, color: "#64748b", margin: "8px 4px" }}>
            조건에 맞는 원본 이미지 문항이 없습니다.
          </p>
        )}
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`studio-source-card${selectedSourceId === item.id ? " is-selected" : ""}`}
            onClick={() => onSelectSource(item)}
          >
            <LazySourceThumbnail url={item.thumbnail_url} alt={item.title || `원본 #${item.id}`} />
            <div className="studio-source-card-body">
              <span className="studio-source-card-title">{item.title || `원본 #${item.id}`}</span>
              <div className="studio-source-card-meta">
                <span className={`studio-source-badge is-${item.authoring_status}`}>
                  {STATUS_LABELS[item.authoring_status]}
                </span>
                {item.grade && <span>{item.grade}</span>}
                {item.unit && <span>{item.unit}</span>}
                {item.claimed_by && <span>작업: {item.claimed_by}</span>}
              </div>
            </div>
          </button>
        ))}
        {loading && <p role="status" style={{ fontSize: 12, margin: "4px" }}>불러오는 중…</p>}
        {!loading && hasNext && (
          <button
            type="button"
            className="studio-source-chip"
            style={{ width: "100%", height: 30 }}
            onClick={() => void fetchPage(page + 1, true)}
          >
            더 보기 ({items.length} / {total})
          </button>
        )}
      </div>
    </div>
  );
}
