import { useRef, useState } from "react";

interface PanelSize {
  storageKey: string;
  minimum: number;
  maximum: number;
  initial: number;
  wide: number;
  direction: 1 | -1;
}

export function usePanelWidth(size: PanelSize) {
  const clamp = (value: number) => Math.max(size.minimum, Math.min(size.maximum, Math.round(value)));
  const [width, setWidth] = useState(() => {
    try {
      const stored = Number(window.localStorage.getItem(size.storageKey));
      if (stored >= size.minimum && stored <= size.maximum) return stored;
    } catch {
      // Layout still works with storage disabled.
    }
    return size.initial;
  });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ pointer: number; x: number; width: number; latestWidth: number } | null>(null);
  const rafRef = useRef<number | null>(null);

  function commit(value: number) {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const next = clamp(value);
    setWidth(next);
    try {
      window.localStorage.setItem(size.storageKey, String(next));
    } catch {
      // Layout still works with storage disabled.
    }
  }

  function scheduleWidth(nextValue: number) {
    if (!drag.current) return;
    drag.current.latestWidth = clamp(nextValue);
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      if (drag.current) {
        setWidth(drag.current.latestWidth);
      }
    });
  }

  return {
    width,
    dragging,
    handle: {
      role: "separator",
      "aria-orientation": "vertical" as const,
      "aria-valuenow": width,
      "aria-valuemin": size.minimum,
      "aria-valuemax": size.maximum,
      tabIndex: 0,
      title: "좌우로 드래그해 너비 조절 · 더블클릭으로 기본/넓게 전환",
      onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        event.currentTarget.focus();
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // ignore if capture is unavailable
        }
        const widthInLayout = event.currentTarget.parentElement
          ?.querySelector(size.direction === 1 ? ":scope > .problem-list-panel" : ":scope > .konva-side-panel")
          ?.getBoundingClientRect().width;
        const startWidth = widthInLayout || width;
        drag.current = { pointer: event.pointerId, x: event.clientX, width: startWidth, latestWidth: startWidth };
        setDragging(true);
      },
      onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
        const active = drag.current;
        if (active?.pointer !== event.pointerId) return;
        scheduleWidth(active.width + size.direction * (event.clientX - active.x));
      },
      onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
        const active = drag.current;
        if (active?.pointer !== event.pointerId) return;
        const finalWidth = active.width + size.direction * (event.clientX - active.x);
        drag.current = null;
        commit(finalWidth);
        setDragging(false);
      },
      onLostPointerCapture(event: React.PointerEvent<HTMLDivElement>) {
        const active = drag.current;
        if (!active || active.pointer !== event.pointerId) return;
        drag.current = null;
        commit(active.latestWidth);
        setDragging(false);
      },
      onDoubleClick() {
        commit(width < (size.wide + size.initial) / 2 ? size.wide : size.initial);
      },
      onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.stopPropagation();
        commit(width + size.direction * (event.key === "ArrowRight" ? 20 : -20));
      },
    },
  };
}
