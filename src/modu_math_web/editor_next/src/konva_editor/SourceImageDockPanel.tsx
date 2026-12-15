import { useEffect, useRef, useState } from "react";
import {
  getCachedSourceBlobUrl,
  loadSourceBlobUrl,
  loadStudioSources,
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
  const [resolvedStudioSource, setResolvedStudioSource] = useState<StudioSourceItem | null>(studioSource);
  const [imageUrl, setImageUrl] = useState<string | null>(() =>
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

  // If no studioSource was passed directly, try finding one linked to this problemId
  // (either by explicit editor_id link, or by matching imported source_reference/title stem).
  useEffect(() => {
    if (studioSource) {
      setResolvedStudioSource(studioSource);
      return;
    }
    setResolvedStudioSource(null);
    if (!problemId) return;
    let active = true;
    const controller = new AbortController();
    const normalized = problemId.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const lastSeg = normalized.split("/").pop() ?? "";
    const stem = lastSeg.endsWith(".dsl.py") ? lastSeg.slice(0, -".dsl.py".length) : lastSeg;
    const queryText = stem && stem !== "problem" ? stem : normalized;
    const expectedPng = normalized.endsWith(".dsl.py")
      ? `${normalized.slice(0, -".dsl.py".length)}.png`
      : `${normalized}.png`;
    const expectedNoLang = expectedPng.includes("/") ? expectedPng.slice(expectedPng.indexOf("/") + 1) : expectedPng;

    void loadStudioSources({ q: queryText, page_size: 10 }, controller.signal)
      .then((res) => {
        if (!active) return;
        const items = res.items ?? [];
        const match =
          items.find((item) => item.editor_id === problemId) ??
          items.find((item) => {
            const ref = (item.source_reference || "").replace(/\\/g, "/").replace(/^\/+/, "");
            return Boolean(ref) && (ref === expectedPng || ref === expectedNoLang || expectedPng.endsWith(`/${ref}`));
          }) ??
          (stem && stem !== "problem"
            ? items.find(
                (item) =>
                  item.title === stem ||
                  (item.source_reference || "").replace(/\\/g, "/").toLowerCase().endsWith(`/${stem.toLowerCase()}.png`),
              )
            : undefined) ??
          null;
        if (match) setResolvedStudioSource(match);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      controller.abort();
    };
  }, [studioSource, problemId]);

  const legacyUrl =
    !resolvedStudioSource && problemId && hasInputPng
      ? `/api/editor/assets/${problemId.split("/").map(encodeURIComponent).join("/")}/input.png`
      : null;

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setError("");
    let active = true;

    if (resolvedStudioSource) {
      const cachedFull = getCachedSourceBlobUrl(resolvedStudioSource.image_url);
      if (cachedFull) {
        setImageUrl(cachedFull);
        setLoading(false);
        setUpgradingFull(false);
        return;
      }

      const cachedThumb = getCachedSourceBlobUrl(resolvedStudioSource.thumbnail_url);
      if (cachedThumb) {
        setImageUrl(cachedThumb);
        setLoading(false);
        setUpgradingFull(true);
      } else {
        setImageUrl(null);
        setLoading(true);
        setUpgradingFull(true);
      }

      if (resolvedStudioSource.thumbnail_url && !cachedThumb) {
        void loadSourceBlobUrl(resolvedStudioSource.thumbnail_url)
          .then((url) => {
            if (active) {
              setImageUrl((prev) => prev ?? url);
              setLoading(false);
            }
          })
          .catch(() => undefined);
      }

      void loadSourceBlobUrl(resolvedStudioSource.image_url)
        .then((fullUrl) => {
          if (active) {
            setImageUrl(fullUrl);
            setLoading(false);
            setUpgradingFull(false);
          }
        })
        .catch(() => {
          if (active) {
            if (!cachedThumb) setError("원본 이미지를 불러오지 못했습니다.");
            setLoading(false);
            setUpgradingFull(false);
          }
        });
      return () => {
        active = false;
      };
    }

    if (legacyUrl) {
      const cached = getCachedSourceBlobUrl(legacyUrl);
      if (cached) {
        setImageUrl(cached);
        setLoading(false);
        setUpgradingFull(false);
        return;
      }
      setImageUrl(null);
      setLoading(true);
      setUpgradingFull(false);
      // Fetch with auth headers so production Render/Worker auth works cleanly without broken <img>.
      void loadSourceBlobUrl(legacyUrl)
        .then((url) => {
          if (active) {
            setImageUrl(url);
            setLoading(false);
          }
        })
        .catch(() => {
          if (active) {
            setImageUrl(null);
            setLoading(false);
            setError("이 문항의 원본 파일(input.png)이 서버에 없거나 아직 B2로 이관되지 않았습니다.");
          }
        });
      return () => {
        active = false;
      };
    }

    setImageUrl(null);
    setLoading(false);
    setUpgradingFull(false);
    return () => {
      active = false;
    };
  }, [resolvedStudioSource, legacyUrl]);

  const hasImage = Boolean(resolvedStudioSource || (legacyUrl && !error));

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
        {resolvedStudioSource ? (
          <span className="source-dock-sub">
            {resolvedStudioSource.image_width}×{resolvedStudioSource.image_height} ·{" "}
            {Math.round(resolvedStudioSource.image_size / 1024)}KB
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
            ) : imageUrl ? (
              <img
                src={imageUrl}
                alt="원본 문제 이미지"
                draggable={false}
                onError={() => {
                  setImageUrl(null);
                  setError("원본 이미지를 표시할 수 없습니다.");
                }}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "center top",
                }}
              />
            ) : (
              <div className="source-dock-empty">{error || "표시할 원본 이미지가 없습니다."}</div>
            )}
          </div>
        </>
      ) : (
        <div className="source-dock-empty">
          {error || "이 문항에는 연결된 원본 이미지가 없습니다."}
        </div>
      )}
    </section>
  );
}
