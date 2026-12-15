import { useEffect, useRef, useState } from "react";
import {
  getCachedSourceBlobUrl,
  loadSourceBlobUrl,
  type StudioSourceItem,
} from "../api/sourceApi";

export interface SourceImageDockPanelProps {
  problemId: string;
  hasInputPng: boolean;
  studioSource: StudioSourceItem | null;
}

export function SourceImageDockPanel({
  problemId,
  hasInputPng,
  studioSource,
}: SourceImageDockPanelProps) {
  const [studioBlobUrl, setStudioBlobUrl] = useState<string | null>(() =>
    studioSource
      ? getCachedSourceBlobUrl(studioSource.image_url) ?? getCachedSourceBlobUrl(studioSource.thumbnail_url)
      : null,
  );
  const [upgradingFull, setUpgradingFull] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const legacyUrl =
    !studioSource && problemId && hasInputPng
      ? `/api/editor/assets/${problemId.split("/").map(encodeURIComponent).join("/")}/input.png`
      : null;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setError("");
    if (!studioSource) {
      setStudioBlobUrl(null);
      setLoading(false);
      setUpgradingFull(false);
      return;
    }

    let active = true;
    const cachedFull = getCachedSourceBlobUrl(studioSource.image_url);
    if (cachedFull) {
      setStudioBlobUrl(cachedFull);
      setLoading(false);
      setUpgradingFull(false);
      return;
    }

    const cachedThumb = getCachedSourceBlobUrl(studioSource.thumbnail_url);
    if (cachedThumb) {
      setStudioBlobUrl(cachedThumb);
      setLoading(false);
      setUpgradingFull(true);
    } else {
      setStudioBlobUrl(null);
      setLoading(true);
      setUpgradingFull(true);
    }

    if (studioSource.thumbnail_url && !cachedThumb) {
      void loadSourceBlobUrl(studioSource.thumbnail_url)
        .then((url) => {
          if (active) {
            setStudioBlobUrl((prev) => prev ?? url);
            setLoading(false);
          }
        })
        .catch(() => undefined);
    }

    void loadSourceBlobUrl(studioSource.image_url)
      .then((fullUrl) => {
        if (active) {
          setStudioBlobUrl(fullUrl);
          setLoading(false);
          setUpgradingFull(false);
        }
      })
      .catch((err) => {
        if (active) {
          if (!cachedThumb) setError(String(err));
          setLoading(false);
          setUpgradingFull(false);
        }
      });

    return () => {
      active = false;
    };
  }, [studioSource, problemId]);

  const activeSrc = studioSource ? studioBlobUrl : legacyUrl;
  const hasImage = Boolean(studioSource || legacyUrl);

  const adjustZoom = (delta: number) => {
    setZoom((z) => Math.max(0.5, Math.min(3, Math.round((z + delta) * 100) / 100)));
  };

  return (
    <section className="source-dock-panel" aria-label="원본 이미지">
      <div className="source-dock-header">
        <span className={`source-presence-badge ${hasImage ? "is-present" : "is-missing"}`}>
          {hasImage ? "원본 이미지 있음" : "원본 이미지 없음"}
        </span>
        {upgradingFull ? <span className="source-dock-sub">고해상도 불러오는 중…</span> : null}
        {studioSource ? (
          <span className="source-dock-sub">
            {studioSource.image_width}×{studioSource.image_height} · {Math.round(studioSource.image_size / 1024)}KB
          </span>
        ) : null}
      </div>

      {hasImage ? (
        <>
          <div className="source-dock-toolbar" role="toolbar" aria-label="원본 이미지 확대 조절">
            <button type="button" onClick={() => adjustZoom(-0.25)}>−</button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => adjustZoom(0.25)}>+</button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              맞춤
            </button>
          </div>

          <div
            className={`source-dock-viewport${dragging ? " is-dragging" : ""}`}
            onWheel={(e) => {
              e.preventDefault();
              adjustZoom(e.deltaY < 0 ? 0.15 : -0.15);
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging(true);
              dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
            }}
            onPointerMove={(e) => {
              const orig = dragOrigin.current;
              if (!orig) return;
              setPan({
                x: orig.panX + (e.clientX - orig.x),
                y: orig.panY + (e.clientY - orig.y),
              });
            }}
            onPointerUp={() => {
              setDragging(false);
              dragOrigin.current = null;
            }}
            onPointerCancel={() => {
              setDragging(false);
              dragOrigin.current = null;
            }}
          >
            {loading ? (
              <div className="source-dock-empty">원본 이미지를 불러오는 중…</div>
            ) : error ? (
              <div className="source-dock-empty" role="alert">{error}</div>
            ) : activeSrc ? (
              <img
                src={activeSrc}
                alt="원본 문제 이미지"
                draggable={false}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "center top",
                }}
              />
            ) : null}
          </div>
        </>
      ) : (
        <div className="source-dock-empty">
          이 문항에는 연결된 원본 이미지가 없습니다.
        </div>
      )}
    </section>
  );
}
