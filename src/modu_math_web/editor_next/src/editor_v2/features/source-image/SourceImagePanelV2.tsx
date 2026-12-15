import { useCallback, useEffect, useState } from "react";
import {
  claimStudioSource,
  loadSourceBlobUrl,
  loadStudioSources,
  releaseStudioSource,
  type StudioSourceItem,
  type StudioSourceStatus,
} from "../../../api/sourceApi";

export interface SourceImagePanelV2Props {
  problemId: string | null;
  hasInputPng: boolean;
  onSelectProblem: (problemId: string) => void;
}

const STATUS_LABELS: Record<StudioSourceStatus, string> = {
  all: "전체",
  unwritten: "미작성",
  unreviewed: "미검토",
  needs_fix: "수정 필요",
  done: "완료",
};

export function SourceImagePanelV2({
  problemId,
  hasInputPng,
  onSelectProblem,
}: SourceImagePanelV2Props) {
  const [status, setStatus] = useState<StudioSourceStatus>("all");
  const [sources, setSources] = useState<StudioSourceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedSource, setSelectedSource] = useState<StudioSourceItem | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [collapsed, setCollapsed] = useState(false);

  const refreshSources = useCallback(async (nextStatus: StudioSourceStatus) => {
    setLoading(true);
    setError("");
    try {
      const res = await loadStudioSources({ status: nextStatus, page_size: 20 });
      setSources(res.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "원본 이미지 목록을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSources(status);
  }, [status, refreshSources]);

  useEffect(() => {
    setBlobUrl(null);
    if (!selectedSource?.image_url) return;
    const controller = new AbortController();
    void loadSourceBlobUrl(selectedSource.image_url, controller.signal)
      .then((url) => {
        if (!controller.signal.aborted) setBlobUrl(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setBlobUrl(null);
      });
    return () => controller.abort();
  }, [selectedSource]);

  const legacyInputUrl =
    problemId && hasInputPng
      ? `/api/editor/assets/${problemId.split("/").map(encodeURIComponent).join("/")}/input.png`
      : null;

  return (
    <div data-testid="v2-source-panel">
      {legacyInputUrl ? (
        <div style={{ marginBottom: 12 }}>
          <div className="v2-row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <strong style={{ fontSize: "0.78rem" }}>현재 문항 원본 (input.png)</strong>
            <div className="v2-row">
              <button
                type="button"
                className="v2-btn"
                style={{ height: 22, padding: "0 6px", fontSize: "0.72rem" }}
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              >
                -
              </button>
              <button
                type="button"
                className="v2-btn"
                style={{ height: 22, padding: "0 6px", fontSize: "0.72rem" }}
                onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              >
                +
              </button>
              <button
                type="button"
                className="v2-btn"
                style={{ height: 22, padding: "0 6px", fontSize: "0.72rem" }}
                onClick={() => setCollapsed((c) => !c)}
              >
                {collapsed ? "펼치기" : "접기"}
              </button>
            </div>
          </div>
          {!collapsed ? (
            <div
              style={{
                border: "1px solid var(--v2-border)",
                borderRadius: 8,
                overflow: "auto",
                maxHeight: 240,
                background: "#ffffff",
                padding: 4,
              }}
            >
              <img
                src={legacyInputUrl}
                alt="문항 원본 이미지"
                style={{ width: `${Math.round(zoom * 100)}%`, display: "block" }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="v2-section-title">Studio 원본 이미지 탐색</div>
      <div className="v2-row" style={{ flexWrap: "wrap", marginBottom: 8 }}>
        {(Object.keys(STATUS_LABELS) as StudioSourceStatus[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`v2-btn ${status === key ? "v2-btn-active" : ""}`}
            style={{ height: 24, fontSize: "0.72rem" }}
            onClick={() => setStatus(key)}
          >
            {STATUS_LABELS[key]}
          </button>
        ))}
      </div>

      {error ? <div className="v2-alert v2-alert-warn">{error}</div> : null}

      {selectedSource && blobUrl ? (
        <div style={{ marginBottom: 10 }}>
          <div className="v2-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
            <strong style={{ fontSize: "0.76rem" }}>{selectedSource.title || `#${selectedSource.id}`}</strong>
            <button
              type="button"
              className="v2-btn"
              style={{ height: 22, fontSize: "0.72rem" }}
              onClick={() => setSelectedSource(null)}
            >
              닫기
            </button>
          </div>
          <div
            style={{
              border: "1px solid var(--v2-border)",
              borderRadius: 8,
              overflow: "auto",
              maxHeight: 220,
              background: "#ffffff",
            }}
          >
            <img src={blobUrl} alt={selectedSource.title} style={{ width: "100%", display: "block" }} />
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="v2-empty">원본 목록을 불러오는 중...</div>
      ) : sources.length === 0 ? (
        <div className="v2-empty">표시할 원본 이미지가 없습니다.</div>
      ) : (
        <div>
          {sources.map((item) => (
            <div
              key={item.id}
              className="v2-list-item"
              style={{ border: "1px solid var(--v2-border)", marginBottom: 6 }}
            >
              <div className="v2-row" style={{ justifyContent: "space-between", width: "100%" }}>
                <strong style={{ fontSize: "0.78rem" }}>
                  {item.title || `원본 #${item.id}`}
                </strong>
                <span className="v2-badge">{STATUS_LABELS[item.authoring_status] ?? item.authoring_status}</span>
              </div>
              <div style={{ fontSize: "0.7rem", color: "var(--v2-text-muted)", marginBottom: 4 }}>
                {item.grade ? `${item.grade}학년` : ""} {item.unit || ""} · {item.compression_mode}
              </div>
              <div className="v2-row" style={{ flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="v2-btn"
                  style={{ height: 24, fontSize: "0.72rem" }}
                  onClick={() => setSelectedSource(item)}
                >
                  원본 보기
                </button>
                {item.editor_id ? (
                  <button
                    type="button"
                    className="v2-btn v2-btn-primary"
                    style={{ height: 24, fontSize: "0.72rem" }}
                    onClick={() => onSelectProblem(item.editor_id!)}
                  >
                    문항 열기
                  </button>
                ) : item.claimed_by ? (
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 24, fontSize: "0.72rem" }}
                    onClick={() => void releaseStudioSource(item.id).then(() => refreshSources(status))}
                  >
                    선점 해제
                  </button>
                ) : (
                  <button
                    type="button"
                    className="v2-btn"
                    style={{ height: 24, fontSize: "0.72rem" }}
                    onClick={() => void claimStudioSource(item.id).then(() => refreshSources(status))}
                  >
                    작업 선점
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
