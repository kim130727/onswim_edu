import { useEffect, useMemo, useRef, useState } from "react";
import {
  parseInlineMathTokens,
  serializeInlineMathTokens,
  type InlineMathToken,
} from "@modu/student-renderer";

const MATH_SYMBOLS = ["×", "÷", "±", "≤", "≥", "≠", "°", "□", "△", "○", "²", "³"] as const;

export interface RichMathTextEditorProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  singleLine?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  onCommit?: () => void;
  onCancel?: () => void;
}

/**
 * Normalizes tokens so every fraction/superscript is flanked by editable text slots.
 * That guarantees users can always place a cursor before, between, or after any fraction chip.
 */
function normalizeEditableTokens(rawValue: string): InlineMathToken[] {
  const parsed = parseInlineMathTokens(rawValue);
  const out: InlineMathToken[] = [];
  for (const tok of parsed) {
    if (tok.type === "text") {
      const prev = out[out.length - 1];
      if (prev && prev.type === "text") {
        prev.value += tok.value;
      } else {
        out.push({ type: "text", value: tok.value });
      }
    } else {
      if (out.length === 0 || out[out.length - 1].type !== "text") {
        out.push({ type: "text", value: "" });
      }
      out.push(tok);
      out.push({ type: "text", value: "" });
    }
  }
  if (out.length === 0) out.push({ type: "text", value: "" });
  if (out[0].type !== "text") out.unshift({ type: "text", value: "" });
  if (out[out.length - 1].type !== "text") out.push({ type: "text", value: "" });
  return out;
}

function estimateInputCh(text: string, minCh = 1.5): number {
  let ch = 0;
  for (const c of text) {
    ch += c.charCodeAt(0) > 0x7f ? 1.85 : 1.05;
  }
  return Math.max(minCh, ch + 0.6);
}

export function RichMathTextEditor({
  label,
  value,
  onChange,
  singleLine = false,
  placeholder,
  autoFocus = false,
  onCommit,
  onCancel,
}: RichMathTextEditorProps) {
  const [codeMode, setCodeMode] = useState(false);
  const tokens = useMemo(() => normalizeEditableTokens(value), [value]);
  const lastTextIdx = useMemo(() => {
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (tokens[i].type === "text") return i;
    }
    return 0;
  }, [tokens]);

  const activeTextIdxRef = useRef<number>(lastTextIdx);
  const caretPosRef = useRef<number>(
    tokens[lastTextIdx]?.type === "text" ? tokens[lastTextIdx].value.length : 0,
  );
  const textRefs = useRef<Record<number, HTMLTextAreaElement | null>>({});
  const fracPartRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const codeRef = useRef<HTMLTextAreaElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRef = useRef<{ kind: "text"; idx: number; pos: number } | { kind: "frac"; key: string } | null>(null);

  const syncTextareaHeights = () => {
    for (const el of Object.values(textRefs.current)) {
      if (!el) continue;
      el.style.height = "0px";
      el.style.height = `${Math.max(24, el.scrollHeight)}px`;
    }
  };

  useEffect(() => {
    if (codeMode) return;
    syncTextareaHeights();
    const surface = surfaceRef.current;
    if (!surface || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncTextareaHeights);
    ro.observe(surface);
    return () => ro.disconnect();
  }, [codeMode, tokens]);

  useEffect(() => {
    if (!autoFocus) return;
    if (codeMode) {
      codeRef.current?.focus();
      return;
    }
    const el = textRefs.current[lastTextIdx];
    if (el) {
      el.focus();
      const end = el.value.length;
      el.setSelectionRange(end, end);
      activeTextIdxRef.current = lastTextIdx;
      caretPosRef.current = end;
    }
  }, [autoFocus, codeMode, lastTextIdx]);

  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    pendingFocusRef.current = null;
    if (pending.kind === "text") {
      const el = textRefs.current[pending.idx];
      if (el) {
        el.focus();
        const pos = Math.min(pending.pos, el.value.length);
        el.setSelectionRange(pos, pos);
        activeTextIdxRef.current = pending.idx;
        caretPosRef.current = pos;
      }
    } else {
      const el = fracPartRefs.current[pending.key];
      if (el) {
        el.focus();
        el.select();
      }
    }
  });

  const emitTokens = (nextTokens: InlineMathToken[]) => {
    onChange(serializeInlineMathTokens(nextTokens));
  };

  const insertAtCursor = (insertToken: InlineMathToken | string) => {
    if (codeMode) {
      const el = codeRef.current;
      const snippet =
        typeof insertToken === "string"
          ? insertToken
          : serializeInlineMathTokens([insertToken]);
      const start = el?.selectionStart ?? value.length;
      const end = el?.selectionEnd ?? value.length;
      const next = value.slice(0, start) + snippet + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        if (!codeRef.current) return;
        const pos = start + snippet.length;
        codeRef.current.focus();
        codeRef.current.setSelectionRange(pos, pos);
      });
      return;
    }

    const idx =
      tokens[activeTextIdxRef.current]?.type === "text"
        ? activeTextIdxRef.current
        : lastTextIdx;
    const target = tokens[idx];
    if (!target || target.type !== "text") return;

    const pos = Math.max(0, Math.min(caretPosRef.current, target.value.length));
    const before = target.value.slice(0, pos);
    const after = target.value.slice(pos);

    if (typeof insertToken === "string") {
      const nextTokens = tokens.map((tok, i) =>
        i === idx && tok.type === "text"
          ? { type: "text" as const, value: before + insertToken + after }
          : tok,
      );
      pendingFocusRef.current = { kind: "text", idx, pos: pos + insertToken.length };
      emitTokens(nextTokens);
      return;
    }

    const nextTokens = [
      ...tokens.slice(0, idx),
      { type: "text" as const, value: before },
      insertToken,
      { type: "text" as const, value: after },
      ...tokens.slice(idx + 1),
    ];
    const newFracIdx = idx + 1;
    const focusPart = insertToken.type === "fraction" && insertToken.whole ? "whole" : "num";
    pendingFocusRef.current = { kind: "frac", key: `${newFracIdx}-${focusPart}` };
    emitTokens(nextTokens);
  };

  const updateTextToken = (idx: number, nextValue: string) => {
    const nextTokens = tokens.map((tok, i) =>
      i === idx && tok.type === "text" ? { type: "text" as const, value: nextValue } : tok,
    );
    emitTokens(nextTokens);
  };

  const updateFractionPart = (
    idx: number,
    part: "whole" | "numerator" | "denominator",
    nextValue: string,
  ) => {
    const nextTokens = tokens.map((tok, i) => {
      if (i !== idx || tok.type !== "fraction") return tok;
      if (part === "whole") {
        return { ...tok, whole: nextValue || undefined };
      }
      return { ...tok, [part]: nextValue };
    });
    emitTokens(nextTokens);
  };

  const removeNonTextToken = (idx: number) => {
    const prevText = tokens[idx - 1];
    const nextText = tokens[idx + 1];
    const prevLen = prevText?.type === "text" ? prevText.value.length : 0;
    const merged =
      (prevText?.type === "text" ? prevText.value : "") +
      (nextText?.type === "text" ? nextText.value : "");
    const nextTokens = [
      ...tokens.slice(0, Math.max(0, idx - 1)),
      { type: "text" as const, value: merged },
      ...tokens.slice(idx + 2),
    ];
    pendingFocusRef.current = { kind: "text", idx: Math.max(0, idx - 1), pos: prevLen };
    emitTokens(nextTokens);
  };

  return (
    <div className={`konva-rich-math-field${singleLine ? " is-single-line" : ""}`}>
      {label ? (
        <div className="konva-rich-math-header">
          <span>{label}</span>
          <button
            type="button"
            className={`konva-rich-math-mode-btn${codeMode ? " is-active" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setCodeMode((prev) => !prev)}
            title="LaTeX 원문 코드 보기/편집 전환"
          >
            {codeMode ? "시각 편집" : "코드"}
          </button>
        </div>
      ) : null}

      {codeMode ? (
        <textarea
          ref={codeRef}
          className="konva-rich-math-code"
          rows={singleLine ? 1 : 3}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onCancel?.();
            } else if (singleLine && e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onCommit?.();
            }
          }}
        />
      ) : (
        <div
          ref={surfaceRef}
          className="konva-rich-math-surface"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              const el = textRefs.current[lastTextIdx];
              if (el) {
                el.focus();
                const end = el.value.length;
                el.setSelectionRange(end, end);
                activeTextIdxRef.current = lastTextIdx;
                caretPosRef.current = end;
              }
            }
          }}
        >
          {tokens.map((tok, idx) => {
            if (tok.type === "text") {
              const isLast = idx === lastTextIdx;
              const isOnlyText = tokens.length === 1;
              const isOnlyEmpty = isOnlyText && !tok.value;
              const isFullWidthRun = isOnlyText || tok.value.includes("\n") || tok.value.length >= 20;
              return (
                <textarea
                  key={`txt-${idx}`}
                  aria-label={isOnlyText ? label : `${label ?? "글자"} ${idx + 1}`}
                  ref={(el) => {
                    textRefs.current[idx] = el;
                  }}
                  rows={1}
                  className={`konva-rich-math-text-run${isFullWidthRun ? " is-full" : isLast ? " is-grow" : ""}`}
                  value={tok.value}
                  placeholder={isOnlyEmpty ? (placeholder ?? "문장을 입력하거나 아래에서 분수를 추가하세요") : ""}
                  style={
                    isFullWidthRun
                      ? { width: "100%" }
                      : isLast
                        ? { minWidth: `min(100%, ${estimateInputCh(tok.value, 2)}ch)` }
                        : { width: `min(100%, ${estimateInputCh(tok.value, 1.2)}ch)` }
                  }
                  onFocus={(e) => {
                    activeTextIdxRef.current = idx;
                    caretPosRef.current = e.currentTarget.selectionStart ?? e.currentTarget.value.length;
                  }}
                  onSelect={(e) => {
                    activeTextIdxRef.current = idx;
                    caretPosRef.current = e.currentTarget.selectionStart ?? e.currentTarget.value.length;
                  }}
                  onChange={(e) => {
                    activeTextIdxRef.current = idx;
                    caretPosRef.current = e.currentTarget.selectionStart ?? e.target.value.length;
                    updateTextToken(idx, e.target.value);
                    e.currentTarget.style.height = "0px";
                    e.currentTarget.style.height = `${Math.max(24, e.currentTarget.scrollHeight)}px`;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      onCancel?.();
                      return;
                    }
                    if (e.key === "Enter" && !e.shiftKey) {
                      if (singleLine) {
                        e.preventDefault();
                        onCommit?.();
                      }
                      return;
                    }
                    if (
                      e.key === "Backspace" &&
                      e.currentTarget.selectionStart === 0 &&
                      e.currentTarget.selectionEnd === 0 &&
                      idx >= 2
                    ) {
                      e.preventDefault();
                      removeNonTextToken(idx - 1);
                    }
                  }}
                />
              );
            }

            if (tok.type === "superscript") {
              return (
                <span key={`sup-${idx}`} className="konva-rich-math-sup-chip">
                  <input
                    type="text"
                    aria-label="위첨자"
                    className="konva-rich-math-mini-input"
                    value={tok.value}
                    style={{ width: `${estimateInputCh(tok.value, 1.8)}ch` }}
                    onChange={(e) => {
                      const nextTokens = tokens.map((item, i) =>
                        i === idx && item.type === "superscript"
                          ? { type: "superscript" as const, value: e.target.value }
                          : item,
                      );
                      emitTokens(nextTokens);
                    }}
                  />
                  <button
                    type="button"
                    className="konva-rich-math-chip-del"
                    aria-label="위첨자 삭제"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => removeNonTextToken(idx)}
                  >
                    ×
                  </button>
                </span>
              );
            }

            if (tok.type !== "fraction") {
              const display = tok.type === "sqrt" ? `√${tok.radicand}` : tok.type === "subscript" ? `_${tok.value}` : tok.value;
              return (
                <span key={`sym-${idx}`} className="konva-rich-math-sup-chip">
                  <span>{display}</span>
                  <button
                    type="button"
                    className="konva-rich-math-chip-del"
                    aria-label="기호 삭제"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => removeNonTextToken(idx)}
                  >
                    ×
                  </button>
                </span>
              );
            }

            return (
              <span key={`frac-${idx}`} className="konva-rich-math-frac-chip">
                {tok.whole !== undefined ? (
                  <input
                    ref={(el) => {
                      fracPartRefs.current[`${idx}-whole`] = el;
                    }}
                    type="text"
                    aria-label="자연수"
                    className="konva-rich-math-frac-whole"
                    value={tok.whole}
                    style={{ width: `${estimateInputCh(tok.whole, 1.8)}ch` }}
                    onChange={(e) => updateFractionPart(idx, "whole", e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        onCancel?.();
                      } else if (singleLine && e.key === "Enter") {
                        e.preventDefault();
                        onCommit?.();
                      }
                    }}
                  />
                ) : null}
                <span className="konva-rich-math-frac-stack">
                  <input
                    ref={(el) => {
                      fracPartRefs.current[`${idx}-num`] = el;
                    }}
                    type="text"
                    aria-label="분자"
                    className="konva-rich-math-frac-part"
                    value={tok.numerator}
                    style={{ width: `${estimateInputCh(tok.numerator, 2.2)}ch` }}
                    onChange={(e) => updateFractionPart(idx, "numerator", e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        onCancel?.();
                      } else if (singleLine && e.key === "Enter") {
                        e.preventDefault();
                        onCommit?.();
                      }
                    }}
                  />
                  <span className="konva-rich-math-frac-bar" aria-hidden="true" />
                  <input
                    ref={(el) => {
                      fracPartRefs.current[`${idx}-den`] = el;
                    }}
                    type="text"
                    aria-label="분모"
                    className="konva-rich-math-frac-part"
                    value={tok.denominator}
                    style={{ width: `${estimateInputCh(tok.denominator, 2.2)}ch` }}
                    onChange={(e) => updateFractionPart(idx, "denominator", e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        onCancel?.();
                      } else if (singleLine && e.key === "Enter") {
                        e.preventDefault();
                        onCommit?.();
                      }
                    }}
                  />
                </span>
                <button
                  type="button"
                  className="konva-rich-math-chip-del"
                  aria-label="분수 삭제"
                  title="분수 삭제"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => removeNonTextToken(idx)}
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="konva-rich-math-toolbar" role="toolbar" aria-label="수학 기호 빠른 삽입">
        <button
          type="button"
          className="konva-rich-math-insert-btn is-primary"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insertAtCursor({ type: "fraction", numerator: "1", denominator: "2" })}
        >
          + 진분수
        </button>
        <button
          type="button"
          className="konva-rich-math-insert-btn is-primary"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => insertAtCursor({ type: "fraction", whole: "1", numerator: "1", denominator: "2" })}
        >
          + 대분수
        </button>
        <span className="konva-rich-math-divider" aria-hidden="true" />
        {MATH_SYMBOLS.map((sym) => (
          <button
            key={sym}
            type="button"
            className="konva-rich-math-sym-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertAtCursor(sym)}
            title={`${sym} 삽입`}
          >
            {sym}
          </button>
        ))}
        {!label ? (
          <button
            type="button"
            className={`konva-rich-math-mode-btn${codeMode ? " is-active" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setCodeMode((prev) => !prev)}
            title="LaTeX 원문 코드 보기/편집 전환"
          >
            {codeMode ? "시각 편집" : "코드"}
          </button>
        ) : null}
        {onCommit ? (
          <button
            type="button"
            className="konva-rich-math-commit-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onCommit}
          >
            완료
          </button>
        ) : null}
      </div>
    </div>
  );
}
