export type InlineMathToken =
  | { type: "text"; value: string }
  | { type: "fraction"; whole?: string; numerator: string; denominator: string }
  | { type: "sqrt"; radicand: string }
  | { type: "superscript"; value: string }
  | { type: "subscript"; value: string }
  | { type: "symbol"; value: string };

const LATEX_SYMBOLS: Record<string, string> = {
  "\\pi": "π",
  "\\alpha": "α",
  "\\beta": "β",
  "\\gamma": "γ",
  "\\theta": "θ",
  "\\sigma": "σ",
  "\\sum": "∑",
  "\\pm": "±",
  "\\leq": "≤",
  "\\le": "≤",
  "\\geq": "≥",
  "\\ge": "≥",
  "\\neq": "≠",
  "\\ne": "≠",
  "\\times": "×",
  "\\div": "÷",
  "\\infty": "∞",
  "\\circ": "°",
};

const INLINE_MATH_RE =
  /(\d+)?\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}|\\sqrt\s*\{([^{}]+)\}|√\(([^()]+)\)|√([0-9A-Za-zπ]+)|(?<![\dA-Za-z_./])(\d+)\s+(\d+)\s*\/\s*(\d+)(?![\dA-Za-z_./])|(?<![\dA-Za-z_./])(\d+|□)\s*\/\s*(\d+|□)(?![\dA-Za-z_./])|\^\{([^{}]+)\}|\^([0-9A-Za-z+-]+)|_\{([^{}]+)\}|_([0-9A-Za-z]+)|(\\(?:pi|alpha|beta|gamma|theta|sigma|sum|pm|leq|le|geq|ge|neq|ne|times|div|infty|circ)\b)/g;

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
    } else if (match[4] !== undefined || match[5] !== undefined || match[6] !== undefined) {
      tokens.push({
        type: "sqrt",
        radicand: match[4] ?? match[5] ?? match[6] ?? "",
      });
    } else if (match[7] !== undefined && match[8] !== undefined && match[9] !== undefined) {
      tokens.push({
        type: "fraction",
        whole: match[7],
        numerator: match[8],
        denominator: match[9],
      });
    } else if (match[10] !== undefined && match[11] !== undefined) {
      tokens.push({
        type: "fraction",
        numerator: match[10],
        denominator: match[11],
      });
    } else if (match[12] !== undefined || match[13] !== undefined) {
      tokens.push({ type: "superscript", value: match[12] ?? match[13] ?? "" });
    } else if (match[14] !== undefined || match[15] !== undefined) {
      tokens.push({ type: "subscript", value: match[14] ?? match[15] ?? "" });
    } else if (match[16] !== undefined) {
      tokens.push({ type: "symbol", value: LATEX_SYMBOLS[match[16]] ?? match[16] });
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
      if (token.type === "text" || token.type === "symbol") return token.value;
      if (token.type === "sqrt") return `\\sqrt{${token.radicand}}`;
      if (token.type === "superscript") {
        return token.value.length === 1 ? `^${token.value}` : `^{${token.value}}`;
      }
      if (token.type === "subscript") {
        return token.value.length === 1 ? `_${token.value}` : `_{${token.value}}`;
      }
      const num = token.numerator;
      const den = token.denominator;
      const whole = token.whole ? token.whole.trim() : "";
      return whole ? `${whole}\\frac{${num}}{${den}}` : `\\frac{${num}}{${den}}`;
    })
    .join("");
}
