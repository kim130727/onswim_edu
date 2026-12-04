import React from "react";
import { hasInlineMath, parseInlineMathTokens } from "./inlineMathParser";

export * from "./inlineMathParser";

export const InlineMathText: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
  if (!hasInlineMath(text)) {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  const tokens = parseInlineMathTokens(text);
  const content = tokens.map((token, idx) => {
    if (token.type === "text") {
      return <React.Fragment key={idx}>{token.value}</React.Fragment>;
    }
    if (token.type === "superscript") {
      return (
        <sup key={idx} className="mm-inline-sup">
          {token.value}
        </sup>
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
