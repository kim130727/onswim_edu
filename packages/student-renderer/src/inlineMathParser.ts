export type InlineMathToken =
  | { type: "text"; value: string }
  | { type: "fraction"; whole?: string; numerator: string; denominator: string }
  | { type: "superscript"; value: string };

const INLINE_MATH_RE =
  /(\d+)?\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}|(?<![\dA-Za-z_./])(\d+)\s+(\d+)\s*\/\s*(\d+)(?![\dA-Za-z_./])|(?<![\dA-Za-z_./])(\d+|□)\s*\/\s*(\d+|□)(?![\dA-Za-z_./])|\^\{([^{}]+)\}|\^([0-9+-]+)/g;

export function hasInlineMath(text: string): boolean {
  if (!text) return false;
  INLINE_MATH_RE.lastIndex = 0;
  return INLINE_MATH_RE.test(text);
}

export function parseInlineMathTokens(text: string): InlineMathToken[] {
  if (!text) return [{ type: "text", value: "" }];
  const tokens: InlineMathToken[] = [];
  INLINE_MATH_RE.lastIndex = 0;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_MATH_RE.exec(text)) !== null) {
    if (match.index > last) {
      tokens.push({ type: "text", value: text.slice(last, match.index) });
    }
    if (match[2] !== undefined && match[3] !== undefined) {
      tokens.push({
        type: "fraction",
        whole: match[1] || undefined,
        numerator: match[2],
        denominator: match[3],
      });
    } else if (match[4] !== undefined && match[5] !== undefined && match[6] !== undefined) {
      tokens.push({
        type: "fraction",
        whole: match[4],
        numerator: match[5],
        denominator: match[6],
      });
    } else if (match[7] !== undefined && match[8] !== undefined) {
      tokens.push({
        type: "fraction",
        numerator: match[7],
        denominator: match[8],
      });
    } else {
      const sup = match[9] ?? match[10] ?? "";
      if (sup) {
        tokens.push({ type: "superscript", value: sup });
      }
    }
    last = match.index + match[0].length;
  }

  if (last < text.length) {
    tokens.push({ type: "text", value: text.slice(last) });
  }
  return tokens.length > 0 ? tokens : [{ type: "text", value: text }];
}

export function serializeInlineMathTokens(tokens: InlineMathToken[]): string {
  return tokens
    .map((token) => {
      if (token.type === "text") return token.value;
      if (token.type === "superscript") {
        return token.value.length === 1 ? `^${token.value}` : `^{${token.value}}`;
      }
      const num = token.numerator;
      const den = token.denominator;
      const whole = token.whole ? token.whole.trim() : "";
      return whole ? `${whole}\\frac{${num}}{${den}}` : `\\frac{${num}}{${den}}`;
    })
    .join("");
}
