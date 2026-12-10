// Lucian UX/UI Prompt #343 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#343
import { useEffect, useRef, useState, type RefObject } from "react";
import "./RocketBackToTop.css";

export function RocketBackToTop({ label, scrollRef }: { label: string; scrollRef?: RefObject<HTMLElement | null> }) {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [flying, setFlying] = useState(false);
  const flight = useRef(0);
  const button = useRef<HTMLButtonElement>(null);
  const layout = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const area = scrollRef?.current ?? document.scrollingElement;
    if (!area) return;
    const target = scrollRef?.current ?? window;
    const update = () => {
      const max = area.scrollHeight - area.clientHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, area.scrollTop / max)) : 0);
      setVisible(max > 0 && area.scrollTop > Math.min(120, max / 2));
    };
    update();
    target.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(scrollRef?.current ?? layout.current?.parentElement ?? document.body);
    if (scrollRef?.current?.firstElementChild) observer?.observe(scrollRef.current.firstElementChild);
    return () => {
      target.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer?.disconnect();
      cancelAnimationFrame(flight.current);
    };
  }, [scrollRef]);

  function launch() {
    const area = scrollRef?.current ?? document.scrollingElement;
    if (!area || flying) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      area.scrollTop = 0;
      button.current?.blur();
      return;
    }
    const from = area.scrollTop;
    const start = performance.now();
    setFlying(true);
    const move = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      area.scrollTop = from * (1 - t) ** 3;
      if (t < 1) flight.current = requestAnimationFrame(move);
      else {
        button.current?.blur();
        setFlying(false);
      }
    };
    flight.current = requestAnimationFrame(move);
  }

  const circumference = 2 * Math.PI * 24;
  return <div ref={layout} className={`ux u343 ${scrollRef ? "is-panel" : ""} ${visible || flying ? "show" : ""} ${flying ? "fly" : ""}`}>
    <button ref={button} type="button" className="u343-up" aria-label={label} disabled={!visible && !flying} onClick={launch}>
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle className="u343-ring" cx="26" cy="26" r="24" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} />
        <path className="u343-ar" d="M26 34V18M19 25l7-7 7 7" />
        <g className="u343-rk"><path className="f" d="M23 33h6l-3 7z" /><path className="b" d="M26 13c4 3 5 9 4 16h-8c-1-7 0-13 4-16z" /><circle className="w" cx="26" cy="22" r="2.2" /><path className="b" d="M22 26l-3 6h4zM30 26l3 6h-4z" /></g>
      </svg>
    </button>
  </div>;
}
