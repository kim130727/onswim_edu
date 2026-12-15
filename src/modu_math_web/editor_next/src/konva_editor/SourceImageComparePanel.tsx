import { useEffect, useRef, useState } from "react";
import {
  getCachedSourceBlobUrl,
  loadSourceBlobUrl,
  type StudioSourceItem,
} from "../api/sourceApi";

const STATUS_LABELS: Record<StudioSourceItem["authoring_status"], string> = {
  unwritten: "미작성",
  unreviewed: "미검토",
  needs_fix: "수정",
  done: "완료",
};

export function SourceImageComparePanel({
  source,
  currentEditorId,
  canLinkCurrent,
  busy = false,
  error = "",
  onStartManualAuthoring,
  onLinkCurrentProblem,
  onOpenLinkedProblem,
  onHide,
}: {
  source: StudioSourceItem;
  currentEditorId: string;
  canLinkCurrent: boolean;
  busy?: boolean;
  error?: string;
  onStartManualAuthoring: (source: StudioSourceItem) => void;
  onLinkCurrentProblem: (source: StudioSourceItem) => void;
  onOpenLinkedProblem: (editorId: string) => void;
  onHide: () => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(
    () => getCachedSourceBlobUrl(source.image_url) ?? getCachedSourceBlobUrl(source.thumbnail_url),
  );
  const [loading, setLoading] = useState(
    () => !getCachedSourceBlobUrl(source.image_url) && !getCachedSourceBlobUrl(source.thumbnail_url),
  );
  const [loadError, setLoadError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOriginRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    let active = true;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    const cachedFull = getCachedSourceBlobUrl(source.image_url);
    if (cachedFull) {
      setBlobUrl(cachedFull);
      setLoading(false);
      setLoadError("");
      return;
    }
    const cachedThumb = getCachedSourceBlobUrl(source.thumbnail_url);
    if (cachedThumb) {
      setBlobUrl(cachedThumb);
      setLoading(false);
    } else {
      setBlobUrl(null);
      setLoading(true);
    }
    setLoadError("");

    // Progressive load: show fast thumbnail first, then upgrade to full-res seamlessly.
    if (source.thumbnail_url && !cachedThumb) {
      void loadSourceBlobUrl(source.thumbnail_url)
        .then((thumbUrl) => {
          if (active) {
            setBlobUrl((prev) => prev ?? thumbUrl);
            setLoading(false);
          }
        })
        .catch(() => undefined);
    }

    void loadSourceBlobUrl(source.image_url)
      .then((nextUrl) => {
        if (active) {
          setBlobUrl(nextUrl);
          setLoading(false);
        }
      })
      .catch((reason) => {
        if (active && !cachedThumb) {
          setLoadError(String(reason));
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [source.image_url, source.thumbnail_url]);

  const adjustZoom = (delta: number) => {
    setZoom((prev) => Math.max(0.5, Math.min(3.0, Math.round((prev + delta) * 100) / 100)));
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const sizeKb = Math.round(source.image_size / 1024);

  return (
    <aside className="source-compare-panel" aria-label="원본 문제 이미지 비교">
      <header className="source-compare-header">
        <div className="source-compare-title">
          <strong title={source.title || `원본 #${source.id}`}>
            {source.title || `원본 #${source.id}`}
          </strong>
          <span>
            <span className={`studio-source-badge is-${source.authoring_status}`}>
              {STATUS_LABELS[source.authoring_status]}
            </span>{" "}
            {source.grade ? `${source.grade} · ` : ""}
            {source.image_width}×{source.image_height} · {sizeKb}KB ({source.compression_mode})
          </span>
        </div>
        <button type="button" onClick={onHide} aria-label="원본 이미지 패널 숨기기">
          숨기기
        </button>
      </header>

      <div className="source-compare-toolbar" role="toolbar" aria-label="원본 이미지 보기 도구">
        <button type="button" onClick={() => adjustZoom(-0.25)} aria-label="축소">−</button>
        <span style={{ fontSize: 11, minWidth: 38, textAlign: "center" }}>{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => adjustZoom(0.25)} aria-label="확대">+</button>
        <button type="button" onClick={resetView}>맞춤</button>
      </div>

      <div
        className={`source-compare-viewport${dragging ? " is-dragging" : ""}`}
        onWheel={(event) => {
          event.preventDefault();
          adjustZoom(event.deltaY < 0 ? 0.15 : -0.15);
        }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          dragOriginRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
        }}
        onPointerMove={(event) => {
          const origin = dragOriginRef.current;
          if (!origin) return;
          setPan({
            x: origin.panX + (event.clientX - origin.x),
            y: origin.panY + (event.clientY - origin.y),
          });
        }}
        onPointerUp={() => {
          setDragging(false);
          dragOriginRef.current = null;
        }}
        onPointerCancel={() => {
          setDragging(false);
          dragOriginRef.current = null;
        }}
      >
        {loading && <span role="status" style={{ fontSize: 12, color: "#64748b" }}>원본 이미지 불러오는 중…</span>}
        {loadError && <span role="alert" style={{ fontSize: 12, color: "#b91c1c", padding: 12 }}>{loadError}</span>}
        {!loading && !loadError && blobUrl && (
          <img
            src={blobUrl}
            alt={source.title || `원본 문항 #${source.id}`}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          />
        )}
      </div>

      <footer className="source-compare-actions">
        {error && <p role="alert" style={{ fontSize: 12, color: "#b91c1c", margin: 0 }}>{error}</p>}
        {!source.editor_id ? (
          <div className="source-compare-actions-row">
            <button
              type="button"
              className="is-primary"
              disabled={busy}
              onClick={() => onStartManualAuthoring(source)}
            >
              {busy ? "문항 생성 중…" : "수동 제작 시작"}
            </button>
            {canLinkCurrent && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onLinkCurrentProblem(source)}
              >
                현재 문항에 연결
              </button>
            )}
          </div>
        ) : (
          <div className="source-compare-actions-row" style={{ alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 11, color: "#475569", overflow: "hidden", textOverflow: "ellipsis" }}>
              연결됨: {source.editor_id}
            </span>
            {source.editor_id !== currentEditorId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onOpenLinkedProblem(source.editor_id!)}
              >
                연결 문항 열기
              </button>
            )}
          </div>
        )}
      </footer>
    </aside>
  );
}
