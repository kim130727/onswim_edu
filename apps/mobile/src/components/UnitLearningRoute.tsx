import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { LearningRoute } from "./LearningRoute";
import "./UnitLearningRoute.css";

export interface UnitRouteStop {
  id: string;
  title: string;
  count: string;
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
        {stops.map((stop) => <button key={stop.id} type="button"
          className="student-path-card unit-route-card" data-unit-stop={stop.id}
          data-drop-target={marker?.active === stop.id || undefined} onClick={() => onSelect(stop.id)} onKeyDown={moveFocus}>
          <strong>{stop.title}</strong><span>{stop.count}</span>
        </button>)}
      </LearningRoute>
      {marker && <span aria-hidden="true" className="unit-route-marker" style={{ left: marker.x, top: marker.y }}>↕</span>}
    </> : <p className="student-empty">{emptyLabel}</p>}
  </div>;
}
