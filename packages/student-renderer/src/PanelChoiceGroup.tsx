// Lucian UX/UI Prompt #015 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#015
// Lucian UX/UI Prompt #019 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#019
import React, { useEffect, useLayoutEffect, useRef } from "react";
import { hasInlineMath, InlineMathText, parseInlineMathTokens } from "./inlineMath";
import "./PanelChoiceGroup.css";
import type { AnswerPanelColumns, ChoiceOption } from "./types";

const EXISTING_MARKER_RE = /^(?:\(\s*[1-9]\d*\s*\)|[①-⑳]|[1-9]\d*[.)]|[ㄱ-ㅎ][.)]|[A-Ea-e][.)])\s*/;
const CIRCLED_MARKER_RE = /^([①-⑳])(\s*)(.+)$/;
const SYMBOL_OR_OX_RE = /^(?:[OoXx○×◯✕]|[<>=≤≥≠+−×÷*/-])$/;

function splitCircledMarker(label: string): { marker: string; space: string; body: string } | null {
  const match = CIRCLED_MARKER_RE.exec(label.trim());
  if (!match) return null;
  return { marker: match[1], space: match[2], body: match[3] };
}

export function shouldShowChoiceNumber(choices: ChoiceOption[]): boolean {
  if (choices.length < 2) return false;
  const labels = choices.map((c) => c.label.trim());
  if (labels.every((l) => SYMBOL_OR_OX_RE.test(l))) return false;
  if (labels.some((l) => EXISTING_MARKER_RE.test(l))) return false;
  return true;
}

function visualChoiceLength(label: string): number {
  const trimmed = label.trim();
  if (!hasInlineMath(trimmed)) return trimmed.length;
  return parseInlineMathTokens(trimmed).reduce((sum, token) => {
    if (token.type === "text" || token.type === "symbol") return sum + token.value.length;
    if (token.type === "superscript" || token.type === "subscript") return sum + Math.max(1, Math.ceil(token.value.length * 0.7));
    if (token.type === "sqrt") return sum + token.radicand.length + 1;
    return sum + (token.whole?.length ?? 0) + Math.max(token.numerator.length, token.denominator.length) + 1;
  }, 0);
}

function getChoiceLayoutMode(choices: ChoiceOption[]): "grid-compact" | "grid-wide" | "stacked" {
  const hasMath = choices.some((c) => hasInlineMath(c.label));
  const maxLen = choices.reduce((max, c) => Math.max(max, visualChoiceLength(c.label)), 0);
  if (maxLen > 18) return "stacked";
  if (hasMath || maxLen > 10) return "grid-wide";
  return "grid-compact";
}

export interface PanelChoiceGroupProps {
  choices: ChoiceOption[];
  fieldIndex: number;
  multi: boolean;
  selectedValues: string[];
  enabled: boolean;
  columns?: AnswerPanelColumns;
  ariaLabel?: string;
  onSelect: (choiceValue: string) => void;
}

export const PanelChoiceGroup: React.FC<PanelChoiceGroupProps> = ({
  choices,
  fieldIndex,
  multi,
  selectedValues,
  enabled,
  columns,
  ariaLabel,
  onSelect,
}) => {
  const groupRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLSpanElement>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hadSelectionRef = useRef(false);

  const showNumbers = shouldShowChoiceNumber(choices);
  const layoutMode = getChoiceLayoutMode(choices);
  const selectedIndex = multi
    ? -1
    : choices.findIndex((choice) => selectedValues.includes(choice.value));

  // Sync the Lucian #015 sliding selection frame to the active single-choice card.
  useLayoutEffect(() => {
    if (multi) return;
    const frame = frameRef.current;
    if (!frame) return;

    if (selectedIndex < 0) {
      hadSelectionRef.current = false;
      frame.classList.remove("is-visible");
      return;
    }

    const activeButton = buttonRefs.current[selectedIndex];
    if (!activeButton) {
      hadSelectionRef.current = false;
      frame.classList.remove("is-visible");
      return;
    }

    const applyRect = () => {
      frame.style.left = `${activeButton.offsetLeft}px`;
      frame.style.top = `${activeButton.offsetTop}px`;
      frame.style.width = `${activeButton.offsetWidth}px`;
      frame.style.height = `${activeButton.offsetHeight}px`;
    };

    let raf1 = 0;
    let raf2 = 0;
    if (!hadSelectionRef.current) {
      frame.classList.add("is-instant");
      applyRect();
      frame.classList.add("is-visible");
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          frame.classList.remove("is-instant");
        });
      });
    } else {
      applyRect();
      frame.classList.add("is-visible");
    }
    hadSelectionRef.current = true;

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [multi, selectedIndex, choices.length, layoutMode, columns]);

  // Keep the sliding frame aligned on container resize or chip width changes.
  useEffect(() => {
    if (multi || selectedIndex < 0 || typeof ResizeObserver === "undefined") return;
    const group = groupRef.current;
    const frame = frameRef.current;
    const activeButton = buttonRefs.current[selectedIndex];
    if (!group || !frame || !activeButton) return;

    const syncFrame = () => {
      const currentButton = buttonRefs.current[selectedIndex];
      if (!currentButton) return;
      frame.classList.add("is-instant");
      frame.style.left = `${currentButton.offsetLeft}px`;
      frame.style.top = `${currentButton.offsetTop}px`;
      frame.style.width = `${currentButton.offsetWidth}px`;
      frame.style.height = `${currentButton.offsetHeight}px`;
      requestAnimationFrame(() => frame.classList.remove("is-instant"));
    };

    const observer = new ResizeObserver(syncFrame);
    observer.observe(group);
    observer.observe(activeButton);
    return () => observer.disconnect();
  }, [multi, selectedIndex]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, choiceIndex: number) => {
    const delta =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (!delta || choices.length < 2) return;
    event.preventDefault();
    const nextIndex = (choiceIndex + delta + choices.length) % choices.length;
    buttonRefs.current[nextIndex]?.focus();
  };

  const explicitColumns =
    typeof columns === "number" && columns >= 1 && columns <= 5 ? columns : null;

  return (
    <div className={`ux u015 u019 modu-choice-root${multi ? " is-multi" : ""}`}>
      <div
        ref={groupRef}
        className={`u015-grp modu-panel-choices ${explicitColumns ? `is-explicit-cols is-cols-${explicitColumns}` : `is-${layoutMode}`}`}
        role="group"
        aria-label={ariaLabel}
      >
        {!multi && <span ref={frameRef} className="u015-frame" aria-hidden="true" />}
        {choices.map((choice, choiceIndex) => {
          const selected = selectedValues.includes(choice.value);
          const isCentered = !showNumbers && layoutMode === "grid-compact";
          const circled = !showNumbers ? splitCircledMarker(choice.label) : null;
          return (
            <button
              key={`${choice.value}-${choiceIndex}`}
              ref={(node) => {
                buttonRefs.current[choiceIndex] = node;
              }}
              type="button"
              className={`u015-opt u019-chip modu-panel-choice${isCentered ? " is-centered" : ""}`}
              aria-pressed={selected}
              data-testid={`panel-choice-${fieldIndex}-${choiceIndex}`}
              disabled={!enabled}
              onKeyDown={(event) => handleKeyDown(event, choiceIndex)}
              onClick={() => onSelect(choice.value)}
            >
              {showNumbers && (
                <span
                  className="u015-num"
                  aria-hidden="true"
                  data-choice-number={choiceIndex + 1}
                >
                  {choiceIndex + 1}
                </span>
              )}
              {circled ? (
                <>
                  <span className="u015-marker">{circled.marker}</span>
                  {circled.space ? " " : null}
                  <span className="u015-label">
                    <InlineMathText text={circled.body} />
                  </span>
                </>
              ) : (
                <span className="u015-label">
                  <InlineMathText text={choice.label} />
                </span>
              )}
              <span className="u019-chk" aria-hidden="true">
                <svg viewBox="0 0 18 18">
                  <path d="M4 9.2L7.3 12.5L14 5.6" />
                </svg>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
