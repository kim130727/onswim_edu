import React from "react";
import { hasInlineMath, parseInlineMathTokens } from "./inlineMathParser";

export * from "./inlineMathParser";

export interface MathSymbolPreset {
  label: string;
  insert: string;
  title: string;
}

export const MATH_SYMBOL_PRESETS: MathSymbolPreset[] = [
  { label: "a/b", insert: "/", title: "분수 (예: 1/2, 7 1/2)" },
  { label: "√", insert: "√", title: "제곱근 (예: √2, √(x+1))" },
  { label: "x²", insert: "^2", title: "제곱" },
  { label: "xⁿ", insert: "^", title: "거듭제곱" },
  { label: "π", insert: "π", title: "원주율 파이" },
  { label: "α", insert: "α", title: "알파" },
  { label: "β", insert: "β", title: "베타" },
  { label: "θ", insert: "θ", title: "세타" },
  { label: "∑", insert: "∑", title: "시그마" },
  { label: "±", insert: "±", title: "플러스마이너스" },
  { label: "≤", insert: "≤", title: "이하" },
  { label: "≥", insert: "≥", title: "이상" },
  { label: "≠", insert: "≠", title: "같지 않다" },
  { label: "°", insert: "°", title: "도(각도)" },
];

export const MathSymbolBar: React.FC<{
  onInsert: (snippet: string) => void;
  className?: string;
  compact?: boolean;
}> = ({ onInsert, className, compact }) => (
  <div
    className={`mm-math-symbol-bar${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}
    role="toolbar"
    aria-label="수학 특수기호 입력"
  >
    {MATH_SYMBOL_PRESETS.map((preset) => (
      <button
        key={preset.label}
        type="button"
        className="mm-math-symbol-btn"
        title={preset.title}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onInsert(preset.insert)}
      >
        {preset.label}
      </button>
    ))}
  </div>
);

export const InlineMathText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  if (!hasInlineMath(text)) {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  const tokens = parseInlineMathTokens(text);
  const content = tokens.map((token, idx) => {
    if (token.type === "text") {
      return <React.Fragment key={idx}>{token.value}</React.Fragment>;
    }
    if (token.type === "symbol") {
      return (
        <span key={idx} className="mm-inline-sym">
          {token.value}
        </span>
      );
    }
    if (token.type === "superscript") {
      return (
        <sup key={idx} className="mm-inline-sup">
          {token.value}
        </sup>
      );
    }
    if (token.type === "subscript") {
      return (
        <sub key={idx} className="mm-inline-sub">
          {token.value}
        </sub>
      );
    }
    if (token.type === "sqrt") {
      return (
        <span key={idx} className="mm-inline-sqrt" aria-label={`루트 ${token.radicand}`}>
          <span className="mm-inline-sqrt-sign" aria-hidden="true">
            √
          </span>
          <span className="mm-inline-sqrt-body">
            <InlineMathText text={token.radicand} />
          </span>
        </span>
      );
    }
    return (
      <span
        key={idx}
        className="mm-inline-frac"
        aria-label={
          token.whole
            ? `${token.whole}과 ${token.denominator}분의 ${token.numerator}`
            : `${token.denominator}분의 ${token.numerator}`
        }
      >
        {token.whole ? <span className="mm-inline-frac-whole">{token.whole}</span> : null}
        <span className="mm-inline-frac-stack">
          <span className="mm-inline-frac-num">{token.numerator}</span>
          <span className="mm-inline-frac-bar" aria-hidden="true" />
          <span className="mm-inline-frac-den">{token.denominator}</span>
        </span>
      </span>
    );
  });

  return className ? <span className={className}>{content}</span> : <>{content}</>;
};
