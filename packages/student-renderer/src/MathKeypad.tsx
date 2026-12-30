// Lucian UX/UI Prompt #336 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#336
import React, { useLayoutEffect, useRef, useState } from "react";
import { translateStudent } from "./strings";
import type { ChoiceOption, StudentLocale } from "./types";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
const COMPARISONS = [">", "=", "<", "≥", "≤", "≠"];
const OPERATORS = ["+", "−", "×", "÷"];
const EXTRA_MATH_SYMBOLS = ["√", "^2", "^", "π", "α", "β", "θ", "∑", "±", "≤", "≥", "≠", "°"];
const FRACTION_DRAFT = /^(-?(?:\d+ )?\d*)\/(\d*)$/;

interface MathKeypadProps {
  locale: StudentLocale;
  label: string;
  kind: string;
  value: string;
  maxLength?: number | null;
  choices?: ChoiceOption[];
  onChange: (value: string) => void;
  onClose: () => void;
}

export function MathKeypad({
  locale, label, kind, value, maxLength, choices, onChange, onClose,
}: MathKeypadProps) {
  const fractionText = value.normalize("NFKC").trim().replace(/−/g, "-").replace(/⁄/g, "/");
  const fraction = kind === "fraction"
    ? FRACTION_DRAFT.exec(fractionText) ?? FRACTION_DRAFT.exec(fractionText.replace(/\s*\/\s*/g, "/"))
    : null;
  const [part, setPart] = useState<0 | 1>(() => fraction?.[1] && !fraction[1].endsWith(" ") && !fraction[2] ? 1 : 0);
  const [showSymbols, setShowSymbols] = useState(false);
  const [whole, numerator, denominator] = fraction
    ? [fraction[1].slice(0, fraction[1].lastIndexOf(" ") + 1), fraction[1].split(" ").at(-1) ?? "", fraction[2]]
    : ["", "", ""];
  const singleSymbol = kind === "comparison_operator" || kind === "operator";
  const symbols = kind === "comparison_operator" ? COMPARISONS : OPERATORS;
  const options = choices?.length ? choices : symbols.map((symbol) => ({ label: symbol, value: symbol }));
  const t = (key: string) => translateStudent(locale, key);
  const keypadRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const keypad = keypadRef.current;
    const surface = keypad?.closest<HTMLElement>(".student-preview-surface, .student-app-shell");
    if (!keypad || !surface || typeof ResizeObserver === "undefined") return;
    const measure = () => surface.style.setProperty("--mm-sheet-height", `${keypad.offsetHeight}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(keypad);
    measure();
    return () => {
      observer.disconnect();
      surface.style.removeProperty("--mm-sheet-height");
    };
  }, []);

  const change = (next: string) => {
    if (maxLength == null || next.length <= maxLength) onChange(next);
  };
  const editPart = (edit: (text: string) => string) => {
    if (!fraction) {
      change(edit(value));
      return;
    }
    change(part === 0 ? `${whole}${edit(numerator)}/${denominator}` : `${whole}${numerator}/${edit(denominator)}`);
  };
  const startFraction = () => {
    if (fraction) {
      setPart(part === 0 ? 1 : 0);
    } else if (/^-?(?:\d+ )?\d*$/.test(value)) {
      change(`${value}/`);
      setPart(value && !value.endsWith(" ") ? 1 : 0);
    }
  };

  return (
    <div ref={keypadRef} className="modu-math-keypad u336" role="group" aria-label={`${label} · ${t("keypad")}`}
      onMouseDown={(event) => {
        // Pointer taps on typing keys leave the input focused for keyboard entry and Enter.
        if (!singleSymbol && event.button === 0 && document.activeElement instanceof HTMLInputElement &&
          event.target instanceof Element && event.target.closest("button:not(.modu-keypad-close)")) {
          event.preventDefault();
        }
      }}
      onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
      {singleSymbol ? (
        <div className="modu-keypad-symbols">
          {options.map((option) => (
            <button key={option.value} type="button" className="modu-keypad-key"
              aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
              {option.label}
            </button>
          ))}
          <button type="button" className="modu-keypad-action modu-keypad-close" onClick={onClose}>{t("keypadClose")}</button>
        </div>
      ) : (
        <>
          {fraction && (
            <div className="modu-keypad-fraction-row">
              {whole && <span>{whole.trim()}</span>}
              <div className="modu-keypad-fraction">
                {[numerator, denominator].map((partValue, index) => {
                  const partLabel = t(index === 0 ? "keypadNumerator" : "keypadDenominator");
                  return (
                    <button key={index} type="button" className="modu-keypad-key"
                      aria-pressed={part === index} aria-label={`${partLabel} ${partValue}`.trim()}
                      onClick={() => setPart(index === 0 ? 0 : 1)}>
                      {partValue || partLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {denominator && !/[1-9]/.test(denominator) && (
            <div className="modu-keypad-error" role="status">{t("keypadZeroDenominator")}</div>
          )}
          <div className="modu-keypad-keys">
            {DIGITS.map((digit) => (
              <button key={digit} type="button" className="modu-keypad-key"
                onClick={() => editPart((text) => kind === "digit" && maxLength === 1 ? digit : text + digit)}>{digit}</button>
            ))}
          </div>
          {(kind === "fraction" || kind === "text" || kind === "expression") && (
            <div className="modu-keypad-extra">
              {kind === "fraction" && (
                <>
                  <button type="button" className="modu-keypad-key is-symbol" onClick={startFraction}>{t("keypadFraction")}</button>
                  {!fraction && (
                    <button type="button" className="modu-keypad-key is-symbol" disabled={!/^-?\d+$/.test(value)}
                      onClick={() => { change(`${value} /`); setPart(0); }}>{t("keypadMixedFraction")}</button>
                  )}
                  {!fraction && (
                    <button type="button" className="modu-keypad-key is-symbol" disabled={value !== ""} onClick={() => change("-")}>−</button>
                  )}
                </>
              )}
              {(kind === "text" || kind === "expression") && [".", "/", ...OPERATORS, ...COMPARISONS, "(", ")", "%"].map((symbol) => (
                <button key={symbol} type="button" className="modu-keypad-key is-symbol"
                  onClick={() => change(value + symbol)}>{symbol}</button>
              ))}
              <button
                type="button"
                className="modu-keypad-key is-symbol"
                aria-pressed={showSymbols}
                onClick={() => setShowSymbols((prev) => !prev)}
              >
                {showSymbols ? "기호 닫기" : "√·π·α"}
              </button>
            </div>
          )}
          {showSymbols && (
            <div className="modu-keypad-extra">
              {EXTRA_MATH_SYMBOLS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  className="modu-keypad-key is-symbol"
                  onClick={() => editPart((text) => text + sym)}
                >
                  {sym}
                </button>
              ))}
            </div>
          )}
          <div className="modu-keypad-actions">
            {(kind === "number" || kind === "decimal" || kind === "integer") && (
              <>
                {kind !== "integer" && (
                  <button type="button" className="modu-keypad-key is-symbol is-inline-symbol" disabled={value.includes(".")}
                    onClick={() => change(value + ".")}>.</button>
                )}
                <button type="button" className="modu-keypad-key is-symbol is-inline-symbol" disabled={value !== ""}
                  onClick={() => change("-")}>−</button>
              </>
            )}
            <button type="button" className="modu-keypad-action" disabled={!value}
              onClick={() => { onChange(""); setPart(0); }}>{t("keypadClear")}</button>
            <button type="button" className="modu-keypad-action" disabled={!value}
              onClick={() => editPart((text) => text.slice(0, -1))}>⌫ {t("keypadBackspace")}</button>
            <button type="button" className="modu-keypad-action modu-keypad-close" onClick={onClose}>{t("keypadClose")}</button>
          </div>
        </>
      )}
    </div>
  );
}
