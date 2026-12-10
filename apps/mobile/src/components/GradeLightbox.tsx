// Lucian UX/UI Prompt #061 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#061
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import "./GradeLightbox.css";

export interface GradeCard {
  key: string;
  title: string;
  count: string;
  mark: string;
}

export function GradeCards({ cards, onOpen }: {
  cards: GradeCard[];
  onOpen: (key: string, trigger: HTMLButtonElement) => void;
}) {
  return <div className="ux u061 u061-grid">
    {cards.map((card) => <button key={card.key} type="button" className="u061-th"
      aria-haspopup="dialog" onClick={(event) => onOpen(card.key, event.currentTarget)}>
      <span className="u061-mark" aria-hidden="true">{card.mark}</span>
      <span className="u061-caption"><strong>{card.title}</strong><span>{card.count}</span></span>
    </button>)}
  </div>;
}

export function GradeLightbox({ title, closeLabel, trigger, onClose, children }: {
  title: string;
  closeLabel: string;
  trigger: HTMLButtonElement;
  onClose: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const animation = useRef<Animation | null>(null);
  const closing = useRef(false);

  function morph(element: HTMLDialogElement, reverse = false) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !trigger.isConnected || !element.animate) return null;
    animation.current?.cancel();
    const from = trigger.getBoundingClientRect();
    const to = element.getBoundingClientRect();
    if (!from.width || !to.width || !from.height || !to.height) return null;
    const frames = [
      { transform: `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width},${from.height / to.height})`, borderRadius: "18px" },
      { transform: "none", borderRadius: "30px" },
    ];
    return element.animate(reverse ? frames.reverse() : frames, { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" });
  }

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    animation.current = morph(element);
    return () => {
      animation.current?.cancel();
      if (element.open) element.close();
    };
  }, [trigger]);

  function close() {
    const element = dialog.current;
    if (!element || closing.current) return;
    closing.current = true;
    element.classList.add("is-closing");
    const finish = () => {
      element.close();
      onClose();
      trigger.focus({ preventScroll: true });
    };
    animation.current = morph(element, true);
    if (animation.current) animation.current.onfinish = finish;
    else finish();
  }

  return <dialog ref={dialog} className="ux u061 u061-view" aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="u061-panel">
      <header className="u061-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="u061-x" aria-label={closeLabel} onClick={close} autoFocus>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>
      {children}
    </div>
  </dialog>;
}
