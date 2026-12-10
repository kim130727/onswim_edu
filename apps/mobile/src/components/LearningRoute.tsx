// Lucian UX/UI Prompt #318 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#318
import { useEffect, useRef, type ReactNode } from "react";
import "./LearningRoute.css";

export function LearningRoute({ children, ordered = false, startMarker }: {
  children: ReactNode[];
  ordered?: boolean;
  startMarker?: ReactNode;
}) {
  const list = useRef<HTMLOListElement | HTMLUListElement>(null);
  const List = ordered ? "ol" : "ul";

  useEffect(() => {
    const route = list.current;
    if (!route) return;
    const draw = () => {
      for (const stop of Array.from(route.children)) {
        if (!(stop instanceof HTMLElement)) continue;
        const bounds = stop.getBoundingClientRect();
        const amount = Math.min(1, Math.max(0, (window.innerHeight * 0.82 - bounds.top) / Math.max(1, bounds.height)));
        stop.style.setProperty("--route-progress", String(amount));
      }
    };
    draw();
    window.addEventListener("scroll", draw, { passive: true, capture: true });
    window.addEventListener("resize", draw);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(draw);
    observer?.observe(route);
    return () => {
      window.removeEventListener("scroll", draw, true);
      window.removeEventListener("resize", draw);
      observer?.disconnect();
    };
  }, []);

  return <List ref={(node) => { list.current = node; }} className="ux u318 learning-route" role="list">
    {children.map((content, index) =>
      <li key={index} className="u318-stop">
        <svg viewBox="0 0 30 70" preserveAspectRatio="none" aria-hidden="true">
          <path className="u318-guide" d={index % 2 ? "M8 0 C8 35 22 35 22 70" : "M22 0 C22 35 8 35 8 70"} />
          <path pathLength={1} className="u318-route" d={index % 2 ? "M8 0 C8 35 22 35 22 70" : "M22 0 C22 35 8 35 8 70"} />
        </svg>
        {index === 0 && startMarker
          ? startMarker
          : <span className="u318-dot" aria-hidden="true">{ordered ? index + 1 : ""}</span>}
        <div className="u318-card">{content}</div>
      </li>
    )}
  </List>;
}
