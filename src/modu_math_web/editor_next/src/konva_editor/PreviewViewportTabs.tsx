// Lucian UX/UI Prompt #416 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#416
import { useLayoutEffect, useRef } from "react";

const viewports = [["full", "전체"], ["tablet", "태블릿"], ["mobile", "모바일"]] as const;
export type PreviewViewport = typeof viewports[number][0];

export function PreviewViewportTabs({ value, onChange, panelId }: {
  value: PreviewViewport;
  onChange: (value: PreviewViewport) => void;
  panelId: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef(0);
  const current = viewports.findIndex(([key]) => key === value);

  useLayoutEffect(() => {
    const root = list.current;
    const tab = root?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (!root || !tab) return;
    const forward = current > previous.current;
    previous.current = current;
    root.style.setProperty("--tl", forward ? ".62s" : ".38s");
    root.style.setProperty("--tr", forward ? ".38s" : ".62s");
    const measure = () => {
      root.style.setProperty("--l", `${tab.offsetLeft}px`);
      root.style.setProperty("--r", `${root.clientWidth - tab.offsetLeft - tab.offsetWidth}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(tab);
    return () => observer.disconnect();
  }, [current]);

  return (
    <div className="ux u416">
      <div ref={list} className="u416-tl" role="tablist" aria-label="미리보기 화면 크기"
        onKeyDown={(event) => {
          const n = viewports.length;
          const destinations: Record<string, number> = { ArrowRight: (current + 1) % n, ArrowLeft: (current + n - 1) % n, Home: 0, End: n - 1 };
          const next = destinations[event.key];
          if (next === undefined) return;
          event.preventDefault();
          onChange(viewports[next][0]);
          list.current?.querySelectorAll("button")[next]?.focus({ preventScroll: true });
        }}>
        <span className="u416-th" aria-hidden="true" />
        {viewports.map(([key, label]) => (
          <button id={`${panelId}-${key}`} key={key} className="u416-tab" type="button"
            role="tab" aria-selected={value === key} aria-controls={value === key ? panelId : undefined}
            tabIndex={value === key ? 0 : -1} onClick={() => onChange(key)}>{label}</button>
        ))}
      </div>
    </div>
  );
}
