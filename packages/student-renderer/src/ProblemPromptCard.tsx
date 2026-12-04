// Lucian UX/UI Prompt #237 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#237
// Lucian UX/UI Prompt #281 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#281
// Lucian UX/UI Prompt #368 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#368
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { InlineMathText } from "./inlineMath";
import "./ProblemPromptCard.css";
import { translateStudent } from "./strings";
import type { StudentLocale } from "./types";

const KO_KEYWORD_RE =
  /(가장\s*큰|가장\s*작은|제일\s*큰|제일\s*작은|더\s*큰|더\s*작은|더\s*많은|더\s*적은|더\s*긴|더\s*짧은|더\s*무거운|더\s*가벼운|옳지\s*않은|알맞지\s*않은|바르지\s*않은|바르게|틀린|아닌|모두|차례대로|큰\s*수부터|작은\s*수부터|각각|남은|나머지|올림|버림|반올림)/g;

const UK_KEYWORD_RE =
  /(найбільш[а-яіїєґ]*|найменш[а-яіїєґ]*|більш[а-яіїєґ]*|менш[а-яіїєґ]*|неправильн[а-яіїєґ]*|залиш[а-яіїєґ]*)/gi;

const MAX_AUTO_HIGHLIGHTS = 3;

export interface PromptSegment {
  text: string;
  highlight: boolean;
}

export function splitPromptSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const lines = trimmed
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const result: string[] = [];

  for (const line of lines) {
    let start = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch !== "." && ch !== "?" && ch !== "!") continue;
      const prev = i > 0 ? line[i - 1] : "";
      const next = i + 1 < line.length ? line[i + 1] : "";
      if (ch === "." && /\d/.test(prev) && /\d/.test(next)) continue;
      if (ch === "." && /^\s*\d+$/.test(line.slice(start, i))) continue;
      if (next && /\s/.test(next)) {
        const chunk = line.slice(start, i + 1).trim();
        if (chunk) result.push(chunk);
        let j = i + 1;
        while (j < line.length && /\s/.test(line[j])) j++;
        start = j;
        i = j - 1;
      }
    }
    const rest = line.slice(start).trim();
    if (rest) result.push(rest);
  }
  return result;
}

function segmentSentence(
  sentence: string,
  locale: StudentLocale,
  useExplicitMarkup: boolean,
  remainingBudget: { count: number },
): PromptSegment[] {
  if (useExplicitMarkup) {
    const parts: PromptSegment[] = [];
    const explicitRe = /\*\*([^*]+)\*\*/g;
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = explicitRe.exec(sentence)) !== null) {
      if (match.index > last) {
        parts.push({ text: sentence.slice(last, match.index), highlight: false });
      }
      parts.push({ text: match[1], highlight: true });
      last = match.index + match[0].length;
    }
    if (last < sentence.length) {
      parts.push({ text: sentence.slice(last), highlight: false });
    }
    return parts.length > 0 ? parts : [{ text: sentence, highlight: false }];
  }

  if (remainingBudget.count <= 0) {
    return [{ text: sentence, highlight: false }];
  }

  const pattern = locale === "uk" ? UK_KEYWORD_RE : KO_KEYWORD_RE;
  pattern.lastIndex = 0;
  const parts: PromptSegment[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while (remainingBudget.count > 0 && (match = pattern.exec(sentence)) !== null) {
    if (match.index > last) {
      parts.push({ text: sentence.slice(last, match.index), highlight: false });
    }
    parts.push({ text: match[0], highlight: true });
    remainingBudget.count -= 1;
    last = match.index + match[0].length;
  }
  if (last < sentence.length) {
    parts.push({ text: sentence.slice(last), highlight: false });
  }
  return parts.length > 0 ? parts : [{ text: sentence, highlight: false }];
}

export interface ProblemPromptCardProps {
  text: string;
  locale: StudentLocale;
  compact?: boolean;
}

export const ProblemPromptCard: React.FC<ProblemPromptCardProps> = ({
  text,
  locale,
  compact = false,
}) => {
  const sentences = useMemo(() => splitPromptSentences(text), [text]);
  const isMultiSentence = sentences.length >= 2;
  const canFocusRead = sentences.length >= 3 && !compact;

  const [highlightActive, setHighlightActive] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const paragraphRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const sentenceRefs = useRef<Array<HTMLSpanElement | null>>([]);

  // Reset focus mode & trigger staggered Lucian #281 highlight sweep when prompt changes.
  useEffect(() => {
    setFocusMode(false);
    setActiveIndex(0);
    setHighlightActive(false);

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      setHighlightActive(true);
      return;
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setHighlightActive(true);
      });
    });
    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [text]);

  const parsedSentences = useMemo(() => {
    const useExplicitMarkup = /\*\*[^*]+\*\*/.test(text);
    const budget = { count: MAX_AUTO_HIGHLIGHTS };
    let delaySec = 0.2;
    return sentences.map((sentence) => {
      const segments = segmentSentence(sentence, locale, useExplicitMarkup, budget);
      return segments.map((segment) => {
        if (!segment.highlight) {
          return { ...segment, duration: undefined, delay: undefined };
        }
        const duration = Math.min(1.1, 0.25 + segment.text.length * 0.045);
        const currentDelay = delaySec;
        delaySec += duration + 0.12;
        return {
          ...segment,
          duration: `${duration.toFixed(2)}s`,
          delay: `${currentDelay.toFixed(2)}s`,
        };
      });
    });
  }, [sentences, locale, text]);

  // Measure active sentence span (supporting multi-line wraps) for Lucian #368 sliding bar.
  const placeFocusBar = useCallback(() => {
    const bar = barRef.current;
    const paragraph = paragraphRef.current;
    const span = sentenceRefs.current[activeIndex];
    if (!bar || !paragraph || !span || !focusMode) return;
    const rects = span.getClientRects();
    const pr = paragraph.getBoundingClientRect();
    const scaleY = paragraph.offsetHeight / (pr.height || 1);
    if (!rects.length) {
      bar.style.transform = `translateY(${span.offsetTop + 3}px)`;
      bar.style.height = `${Math.max(10, span.offsetHeight - 6)}px`;
      return;
    }
    const top = (rects[0].top - pr.top) * scaleY;
    const bottom = (rects[rects.length - 1].bottom - pr.top) * scaleY;
    bar.style.transform = `translateY(${(top + 3).toFixed(1)}px)`;
    bar.style.height = `${Math.max(10, bottom - top - 6).toFixed(1)}px`;
  }, [activeIndex, focusMode]);

  useLayoutEffect(() => {
    if (!focusMode) return;
    placeFocusBar();
  }, [focusMode, activeIndex, placeFocusBar]);

  useEffect(() => {
    if (!focusMode || typeof ResizeObserver === "undefined") return;
    const paragraph = paragraphRef.current;
    if (!paragraph) return;
    const observer = new ResizeObserver(placeFocusBar);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [focusMode, placeFocusBar]);

  const moveFocus = (delta: number) => {
    setActiveIndex((prev) => Math.max(0, Math.min(sentences.length - 1, prev + delta)));
  };

  const handleParagraphKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!focusMode) return;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      moveFocus(1);
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      moveFocus(-1);
    }
  };

  return (
    <div
      className={`modu-student-prompt-wrap ux u281 u368${highlightActive ? " is-on" : ""}${focusMode ? " is-f" : ""}`}
    >
      {canFocusRead && (
        <div className="u368-hd">
          {focusMode ? (
            <span className="u368-status" aria-live="polite">
              <span>{translateStudent(locale, "focusReadingLabel")} ·</span>
              <span className="u368-n" aria-hidden="true">
                <i style={{ transform: `translateY(${-16 * activeIndex}px)` }}>
                  {sentences.map((_, i) => (
                    <b key={i}>{i + 1}</b>
                  ))}
                </i>
              </span>
              <span>/ {sentences.length}</span>
            </span>
          ) : (
            <span />
          )}
          <div className="u368-controls">
            {focusMode && (
              <>
                <button
                  type="button"
                  className="u368-step"
                  aria-label={translateStudent(locale, "previous")}
                  disabled={activeIndex <= 0}
                  onClick={() => moveFocus(-1)}
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M10 12L6 8L10 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="u368-step"
                  aria-label={translateStudent(locale, "next")}
                  disabled={activeIndex >= sentences.length - 1}
                  onClick={() => moveFocus(1)}
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </>
            )}
            <button
              type="button"
              className="u368-off"
              data-testid="prompt-focus-toggle"
              aria-pressed={focusMode}
              onClick={() => {
                setFocusMode((prev) => !prev);
                setActiveIndex(0);
              }}
            >
              {focusMode
                ? translateStudent(locale, "focusReadingOff")
                : translateStudent(locale, "focusReadingOn")}
            </button>
          </div>
        </div>
      )}

      <div
        ref={paragraphRef}
        className={`modu-student-prompt u281-p u368-p${isMultiSentence ? " is-multi-sentence" : ""}`}
        tabIndex={focusMode ? 0 : undefined}
        aria-label={focusMode ? translateStudent(locale, "focusReadingHint") : undefined}
        onKeyDown={handleParagraphKeyDown}
      >
        {canFocusRead && <span ref={barRef} className="u368-bar" aria-hidden="true" />}
        {parsedSentences.map((segments, sentenceIdx) => {
          const isLast = sentenceIdx === parsedSentences.length - 1;
          const roleClass = isMultiSentence ? (isLast ? " is-question" : " is-context") : "";
          const activeClass = focusMode && sentenceIdx === activeIndex ? " on" : "";
          return (
            <span
              key={sentenceIdx}
              ref={(node) => {
                sentenceRefs.current[sentenceIdx] = node;
              }}
              className={`u368-s${roleClass}${activeClass}`}
              data-sentence-index={sentenceIdx}
              onClick={focusMode ? () => setActiveIndex(sentenceIdx) : undefined}
            >
              {segments.map((seg, segIdx) =>
                seg.highlight ? (
                    <mark
                      key={segIdx}
                      className="u281-mk"
                      style={
                        {
                          "--d": seg.duration,
                          "--w": seg.delay,
                        } as React.CSSProperties
                      }
                    >
                      <InlineMathText text={seg.text} />
                    </mark>
                  ) : (
                    <React.Fragment key={segIdx}>
                      <InlineMathText text={seg.text} />
                    </React.Fragment>
                  ),
              )}
              {!isMultiSentence && sentenceIdx < parsedSentences.length - 1 ? " " : null}
            </span>
          );
        })}
      </div>
    </div>
  );
};
