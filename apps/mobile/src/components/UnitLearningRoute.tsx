import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { LearningRoute } from "./LearningRoute";
import "./UnitLearningRoute.css";

export interface UnitRouteStop {
  id: string;
  title: string;
  count: string;
}

const DOODLE_TONE_COUNT = 6;

/** Hand-drawn Open Doodles inspired math/study mini illustrations (original inline SVG). */
function UnitDoodleArt({ variant }: { variant: number }) {
  switch (variant % DOODLE_TONE_COUNT) {
    case 0: // Hand-drawn pencil & sparkle
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M14 48L20 34L43 11C45.5 8.5 49.5 8.5 52 11C54.5 13.5 54.5 17.5 52 20L29 43L14 48Z" fill="#ffcf77" stroke="#1a241f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M38 16L47 25" stroke="#1a241f" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M14 48L22 45L17 40L14 48Z" fill="#1a241f" />
          <path d="M14 17C16 14 18 14 20 17M17 11V21" stroke="#1f6b47" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M46 43L54 43M50 39V47" stroke="#e78276" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 1: // Hand-drawn open notebook
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M10 19C16 16 25 16 32 20C39 16 48 16 54 19V47C48 44 39 44 32 48C25 44 16 44 10 47V19Z" fill="#ffffff" stroke="#1a241f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M32 20V48" stroke="#1a241f" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M15 26H26M15 32H25M15 38H23" stroke="#4e76c4" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M38 26H49M38 32H47M38 38H44" stroke="#78e185" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 2: // Hand-drawn lightbulb idea
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M22 36C18 32 17 24 21 18C26 11 38 11 43 18C47 24 46 32 42 36C40 38 39 41 39 44H25C25 41 24 38 22 36Z" fill="#ffdf8e" stroke="#1a241f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M26 49H38M28 53H36" stroke="#1a241f" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M32 7V4M13 15L10 12M51 15L54 12M11 28H7M57 28H53" stroke="#c98b1e" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 3: // Hand-drawn set square & ruler
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M13 50L13 14L50 50H13Z" fill="#9ddadb" stroke="#1a241f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M21 42V29L34 42H21Z" fill="#ffffff" stroke="#1a241f" strokeWidth="2" strokeLinejoin="round" />
          <path d="M13 24H17M13 32H17M13 40H17M25 50V46M35 50V46" stroke="#1a241f" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 4: // Hand-drawn paper plane & trail
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M10 30L52 13L38 49L28 36L10 30Z" fill="#b8c9f0" stroke="#1a241f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M52 13L28 36L29 48L35 42" stroke="#1a241f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 45C16 49 21 48 23 44" stroke="#4e76c4" strokeWidth="2.2" strokeDasharray="3 4" strokeLinecap="round" />
        </svg>
      );
    default: // Hand-drawn star trophy badge
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M32 11L37.5 23.5L51 25L41 34L43.8 47.5L32 40.5L20.2 47.5L23 34L13 25L26.5 23.5L32 11Z" fill="#f7b2a6" stroke="#1a241f" strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="51" cy="14" r="3" fill="#ffcf77" stroke="#1a241f" strokeWidth="1.8" />
          <circle cx="14" cy="46" r="2.5" fill="#9ddadb" stroke="#1a241f" strokeWidth="1.8" />
        </svg>
      );
  }
}

export function UnitLearningRoute({ stops, instructions, markerLabel, emptyLabel, onSelect }: {
  stops: UnitRouteStop[];
  instructions: string;
  markerLabel: string;
  emptyLabel: string;
  onSelect: (id: string) => void;
}) {
  const instructionsId = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number; moved: boolean } | null>(null);
  const [marker, setMarker] = useState<{ x: number; y: number; active: string | null } | null>(null);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function targetAt(x: number, y: number) {
    const area = scroller.current;
    if (!area) return null;
    const bounds = area.getBoundingClientRect();
    if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return null;
    const row = document.elementFromPoint(x, y)?.closest(".u318-stop");
    if (!row || !area.contains(row)) return null;
    return row.querySelector<HTMLElement>("[data-unit-stop]")?.dataset.unitStop ?? null;
  }

  function follow() {
    const area = scroller.current;
    const point = drag.current;
    if (!area || !point?.moved) return;
    const bounds = area.getBoundingClientRect();
    const edge = 48;
    if (area.scrollHeight > area.clientHeight + 2) {
      if (point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom) {
        const offset = point.y < bounds.top + edge ? point.y - bounds.top - edge
          : point.y > bounds.bottom - edge ? point.y - bounds.bottom + edge : 0;
        area.scrollTop += Math.max(-14, Math.min(14, offset * .23));
      }
    } else {
      const vh = window.innerHeight || 800;
      const offset = point.y < edge ? point.y - edge
        : point.y > vh - edge ? point.y - (vh - edge) : 0;
      if (offset !== 0) window.scrollBy(0, Math.max(-14, Math.min(14, offset * .23)));
    }
    const active = targetAt(point.x, point.y);
    setMarker((previous) => previous?.x === point.x && previous.y === point.y && previous.active === active
      ? previous : { x: point.x, y: point.y, active });
    frame.current = requestAnimationFrame(follow);
  }

  function start(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, moved: false };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const point = drag.current;
    if (!point || point.id !== event.pointerId) return;
    point.x = event.clientX;
    point.y = event.clientY;
    if (point.moved || Math.hypot(point.x - point.startX, point.y - point.startY) < 8) return;
    point.moved = true;
    follow();
  }

  function end(event: PointerEvent<HTMLButtonElement>, commit: boolean) {
    const point = drag.current;
    if (!point || point.id !== event.pointerId) return;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    setMarker(null);
    const target = commit && point.moved ? targetAt(event.clientX, event.clientY) : null;
    if (target) onSelect(target);
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
    const buttons = Array.from(scroller.current?.querySelectorAll<HTMLButtonElement>("[data-unit-stop]") ?? []);
    const index = buttons.indexOf(event.currentTarget);
    const next = event.key === "ArrowDown" ? Math.min(buttons.length - 1, index + 1)
      : event.key === "ArrowUp" ? Math.max(0, index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? buttons.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  }

  return <div className="unit-route" ref={scroller}>
    {stops.length ? <>
      <p className="unit-route-instructions" id={instructionsId}>{instructions}</p>
      <LearningRoute startMarker={
        <button type="button" className="u318-dot unit-route-handle" aria-label={markerLabel} aria-describedby={instructionsId}
          onPointerDown={start} onPointerMove={move} onPointerUp={(event) => end(event, true)}
          onPointerCancel={(event) => end(event, false)} onLostPointerCapture={(event) => end(event, false)}
          onClick={(event) => { if (event.detail === 0) scroller.current?.querySelector<HTMLButtonElement>("[data-unit-stop]")?.focus(); }}>
          <span aria-hidden="true">↕</span>
        </button>
      }>
        {stops.map((stop, idx) => <button key={stop.id} type="button"
          className="student-path-card unit-route-card"
          data-unit-stop={stop.id}
          data-doodle-tone={idx % DOODLE_TONE_COUNT}
          data-drop-target={marker?.active === stop.id || undefined}
          onClick={() => onSelect(stop.id)}
          onKeyDown={moveFocus}>
          <span className="unit-route-card-main">
            <span className="unit-route-step-pill">{String(idx + 1).padStart(2, "0")}</span>
            <strong>{stop.title}</strong>
            <span className="unit-route-count-pill">{stop.count}</span>
          </span>
          <span className="unit-route-doodle-wrap">
            <UnitDoodleArt variant={idx} />
          </span>
        </button>)}
      </LearningRoute>
      {marker && <span aria-hidden="true" className="unit-route-marker" style={{ left: marker.x, top: marker.y }}>↕</span>}
    </> : <p className="student-empty">{emptyLabel}</p>}
  </div>;
}
