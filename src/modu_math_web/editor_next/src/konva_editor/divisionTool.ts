import type { EditorShape, InputStyle, LineShape, PathShape, RectShape, TextShape } from "../types/editorShape";

export type DivisionMode = "horizontal" | "long_division" | "check_equation";
export type DivisionResultDisplay = "none" | "answer" | "blanks";

export interface DivisionConfig {
  mode: DivisionMode;
  dividend: string;
  divisor: string;
  showSteps: boolean;
  showGridLines: boolean;
  resultDisplay: DivisionResultDisplay;
  /** Whole-operand blank flags (e.g. "□ ÷ 2") */
  blankWholeDividend?: boolean;
  blankWholeDivisor?: boolean;
  /** Per-digit blank keys: "divd:0", "divd:1", "divs:0", "quot:0", "rem:0" */
  blankKeys: string[];
  labelPrefix?: string;
}

export interface LongDivisionStep {
  productStr: string;
  productRightCol: number; // 0-based index from left of dividend
  bringDownStr: string;
  bringDownRightCol: number;
}

export interface DivisionMeta {
  valid: boolean;
  error?: string;
  dividendStr: string;
  divisorStr: string;
  quotient: number;
  quotientStr: string;
  remainder: number;
  remainderStr: string;
  steps: LongDivisionStep[];
}

export interface DivisionBuildResult {
  shapes: EditorShape[];
  answers: Array<{ value: string; ref: string }>;
  quotient: number;
  remainder: number;
  width: number;
  height: number;
}

const DIV_GRID = {
  colStep: 36,
  rowStep: 40,
  digitFontSize: 28,
  boxSize: 28,
  fontFamily: '"Noto Sans KR", "Pretendard", sans-serif',
  textColor: "#0F172A",
  lineColor: "#1E293B",
  gridLineColor: "#CBD5E1",
  blankFill: "#F5F7FF",
  blankStroke: "#4F46E5",
} as const;

const DIGIT_INPUT_STYLE: InputStyle = {
  font_size_mode: "auto",
  font_size_adjust: 0,
  min_font_size: 14,
  max_font_size: 48,
  font_weight: 700,
  horizontal_align: "center",
  vertical_align: "middle",
  padding: 5,
  text_color: "#111827",
};

function sanitizeInt(raw: string): string {
  return raw.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
}

export function computeDivisionMeta(config: DivisionConfig): DivisionMeta {
  const dividendStr = sanitizeInt(config.dividend);
  const divisorStr = sanitizeInt(config.divisor);
  if (!dividendStr || !divisorStr) {
    return {
      valid: false,
      error: "나누어지는 수와 나누는 수를 입력해 주세요.",
      dividendStr,
      divisorStr,
      quotient: 0,
      quotientStr: "",
      remainder: 0,
      remainderStr: "",
      steps: [],
    };
  }
  const dividend = Number(dividendStr);
  const divisor = Number(divisorStr);
  if (divisor <= 0) {
    return {
      valid: false,
      error: "나누는 수는 1 이상이어야 합니다.",
      dividendStr,
      divisorStr,
      quotient: 0,
      quotientStr: "",
      remainder: 0,
      remainderStr: "",
      steps: [],
    };
  }

  const quotient = Math.floor(dividend / divisor);
  const remainder = dividend % divisor;
  const quotientStr = String(quotient);
  const remainderStr = String(remainder);

  // Compute textbook long-division steps
  const steps: LongDivisionStep[] = [];
  let cur = 0;
  let started = false;
  for (let i = 0; i < dividendStr.length; i += 1) {
    cur = cur * 10 + Number(dividendStr[i]);
    const qDigit = Math.floor(cur / divisor);
    if (!started && qDigit === 0 && i < dividendStr.length - 1) {
      continue;
    }
    started = true;
    const prod = qDigit * divisor;
    const rem = cur - prod;
    const hasNext = i + 1 < dividendStr.length;
    const nextBringDown = hasNext ? rem * 10 + Number(dividendStr[i + 1]) : rem;
    steps.push({
      productStr: String(prod),
      productRightCol: i,
      bringDownStr: String(nextBringDown),
      bringDownRightCol: hasNext ? i + 1 : i,
    });
    cur = rem;
  }

  return {
    valid: true,
    dividendStr,
    divisorStr,
    quotient,
    quotientStr,
    remainder,
    remainderStr,
    steps,
  };
}

export function buildDivisionShapes(
  config: DivisionConfig,
  origin: { x: number; y: number },
  nextId: (prefix: string) => string,
): DivisionBuildResult {
  const meta = computeDivisionMeta(config);
  const shapes: EditorShape[] = [];
  const answers: Array<{ value: string; ref: string }> = [];
  if (!meta.valid) {
    return { shapes, answers, quotient: 0, remainder: 0, width: 0, height: 0 };
  }

  const blankSet = new Set(config.blankKeys ?? []);
  const prefixText = (config.labelPrefix ?? "").trim();
  const baseX = origin.x;
  const baseY = origin.y;
  let answerOrder = 0;

  // Shared horizontal helpers
  const makeHorizontalRunner = () => {
    const fontSize = 32;
    const digitW = 23;
    let curX = baseX;

    const pushHText = (txt: string, w: number, idPrefix: string) => {
      shapes.push({
        id: nextId(idPrefix),
        type: "text",
        x: curX,
        y: baseY + 2,
        width: w,
        height: 40,
        text: txt,
        fontSize,
        fontFamily: DIV_GRID.fontFamily,
        fill: DIV_GRID.textColor,
        align: "center",
        lineHeight: 1.25,
        sourceKind: "text",
      });
      curX += w;
    };

    const pushHBlank = (expected: string, idPrefix: string, w = 36, maxLen = 1) => {
      const bid = nextId(idPrefix);
      shapes.push({
        id: bid,
        type: "rect",
        x: curX + 2,
        y: baseY + 3,
        width: w,
        height: 36,
        fill: DIV_GRID.blankFill,
        stroke: DIV_GRID.blankStroke,
        strokeWidth: 1.8,
        cornerRadius: 8,
        interaction: {
          type: "input",
          role: "answer",
          value_type: maxLen === 1 ? "digit" : "integer",
          max_length: maxLen,
          include_in_submission: true,
          order: answerOrder++,
          group_id: "final_answer",
          auto_advance: maxLen === 1,
          keyboard: "number",
        },
        input_style: DIGIT_INPUT_STYLE,
      });
      answers.push({ value: expected, ref: bid });
      curX += w + 4;
    };

    const pushHNumber = (numStr: string, keyPrefix: string, wholeBlank = false) => {
      if (wholeBlank) {
        pushHBlank(numStr, `div_${keyPrefix}_whole`, Math.max(46, numStr.length * 22 + 12), numStr.length);
        return;
      }
      const len = numStr.length;
      const hasDigitBlank = Array.from({ length: len }, (_, idx) => blankSet.has(`${keyPrefix}:${len - 1 - idx}`)).some(Boolean);
      if (!hasDigitBlank) {
        pushHText(numStr, Math.max(26, len * digitW), `div_${keyPrefix}`);
        return;
      }
      for (let i = 0; i < len; i += 1) {
        const place = len - 1 - i;
        const d = numStr[i];
        if (blankSet.has(`${keyPrefix}:${place}`)) {
          pushHBlank(d, `div_${keyPrefix}_b${place}`, 30, 1);
        } else {
          pushHText(d, digitW, `div_${keyPrefix}_d${place}`);
        }
      }
    };

    return { pushHText, pushHBlank, pushHNumber, getWidth: () => curX - baseX };
  };

  // Mode 1: Horizontal Division (□ ÷ 2, 59 ÷ 5, 59 ÷ 5 = □ … □)
  if (config.mode === "horizontal") {
    const h = makeHorizontalRunner();
    if (prefixText) h.pushHText(prefixText, Math.max(36, prefixText.length * 18 + 8), "div_prefix");
    h.pushHNumber(meta.dividendStr, "divd", Boolean(config.blankWholeDividend));
    h.pushHText("÷", 36, "div_op");
    h.pushHNumber(meta.divisorStr, "divs", Boolean(config.blankWholeDivisor));

    if (config.resultDisplay === "answer") {
      h.pushHText("=", 34, "div_eq");
      h.pushHNumber(meta.quotientStr, "quot");
      if (meta.remainder > 0) {
        h.pushHText("…", 30, "div_dots");
        h.pushHNumber(meta.remainderStr, "rem");
      }
    } else if (config.resultDisplay === "blanks") {
      h.pushHText("=", 34, "div_eq");
      h.pushHBlank(meta.quotientStr, "div_q_ans", Math.max(46, meta.quotientStr.length * 22 + 12), meta.quotientStr.length);
      if (meta.remainder > 0) {
        h.pushHText("…", 30, "div_dots");
        h.pushHBlank(meta.remainderStr, "div_r_ans", Math.max(42, meta.remainderStr.length * 22 + 12), meta.remainderStr.length);
      }
    }

    return {
      shapes,
      answers,
      quotient: meta.quotient,
      remainder: meta.remainder,
      width: h.getWidth(),
      height: 48,
    };
  }

  // Mode 3: Verification / Check Equation (5 × 11 + 4 = 59)
  if (config.mode === "check_equation") {
    const h = makeHorizontalRunner();
    if (prefixText) h.pushHText(prefixText, Math.max(36, prefixText.length * 18 + 8), "div_prefix");
    h.pushHNumber(meta.divisorStr, "divs", Boolean(config.blankWholeDivisor));
    h.pushHText("×", 34, "div_mul");
    h.pushHNumber(meta.quotientStr, "quot", config.resultDisplay === "blanks");
    if (meta.remainder > 0) {
      h.pushHText("+", 34, "div_plus");
      h.pushHNumber(meta.remainderStr, "rem", config.resultDisplay === "blanks");
    }
    h.pushHText("=", 34, "div_eq");
    h.pushHNumber(meta.dividendStr, "divd", Boolean(config.blankWholeDividend));

    return {
      shapes,
      answers,
      quotient: meta.quotient,
      remainder: meta.remainder,
      width: h.getWidth(),
      height: 48,
    };
  }

  // Mode 2: Long Division (divisor ⟌ dividend)
  const colStep = DIV_GRID.colStep;
  const rowStep = DIV_GRID.rowStep;
  const divCols = meta.divisorStr.length;
  const divdCols = meta.dividendStr.length;
  const leftPad = prefixText ? 44 : 0;
  const bracketGap = 16;
  const divisorLeft = baseX + leftPad;
  const dividendLeft = divisorLeft + divCols * colStep + bracketGap;
  const totalWidth = leftPad + divCols * colStep + bracketGap + divdCols * colStep + 8;

  const divdColX = (colIndexFromLeft: number) => dividendLeft + colIndexFromLeft * colStep;

  const pushDigit = (digit: string, x: number, y: number, idPrefix: string) => {
    const t: TextShape = {
      id: nextId(idPrefix),
      type: "text",
      x,
      y,
      width: colStep,
      height: 36,
      text: digit,
      fontSize: DIV_GRID.digitFontSize,
      fontFamily: DIV_GRID.fontFamily,
      fill: DIV_GRID.textColor,
      align: "center",
      lineHeight: 1.25,
      sourceKind: "text",
    };
    shapes.push(t);
  };

  const pushBlank = (expected: string, x: number, y: number, idPrefix: string) => {
    const bid = nextId(idPrefix);
    const box: RectShape = {
      id: bid,
      type: "rect",
      x: x + (colStep - DIV_GRID.boxSize) / 2,
      y: y + 3,
      width: DIV_GRID.boxSize,
      height: DIV_GRID.boxSize,
      fill: DIV_GRID.blankFill,
      stroke: DIV_GRID.blankStroke,
      strokeWidth: 1.8,
      cornerRadius: 8,
      interaction: {
        type: "input",
        role: "answer",
        value_type: "digit",
        max_length: 1,
        include_in_submission: true,
        order: answerOrder++,
        group_id: "final_answer",
        auto_advance: true,
        keyboard: "number",
      },
      input_style: DIGIT_INPUT_STYLE,
    };
    shapes.push(box);
    answers.push({ value: expected, ref: bid });
  };

  if (prefixText) {
    shapes.push({
      id: nextId("div_prefix"),
      type: "text",
      x: baseX,
      y: baseY + rowStep + 4,
      width: 40,
      height: 34,
      text: prefixText,
      fontSize: 22,
      fontFamily: DIV_GRID.fontFamily,
      fill: DIV_GRID.textColor,
      align: "left",
      lineHeight: 1.25,
      sourceKind: "text",
    });
  }

  const quotY = baseY + 2;
  const barY = baseY + rowStep;
  const divdY = barY + 8;

  // Quotient row (right-aligned to dividend)
  const qLen = meta.quotientStr.length;
  for (let i = 0; i < qLen; i += 1) {
    const colIdx = divdCols - qLen + i;
    const place = qLen - 1 - i;
    const d = meta.quotientStr[i];
    if (config.resultDisplay === "blanks" || blankSet.has(`quot:${place}`)) {
      pushBlank(d, divdColX(colIdx), quotY, `div_q_${place}`);
    } else if (config.resultDisplay === "answer") {
      pushDigit(d, divdColX(colIdx), quotY, `div_q_${place}`);
    }
  }

  // Long division bracket: top vinculum + curved left divider
  const topBar: LineShape = {
    id: nextId("div_bar"),
    type: "line",
    x: dividendLeft - 6,
    y: barY,
    points: [0, 0, divdCols * colStep + 10, 0],
    stroke: DIV_GRID.lineColor,
    strokeWidth: 2.2,
  };
  shapes.push(topBar);

  const curveBracket: PathShape = {
    id: nextId("div_curve"),
    type: "path",
    x: dividendLeft - 14,
    y: barY,
    width: 12,
    height: rowStep + 2,
    d: `M 8 0 Q 14 ${Math.round(rowStep * 0.5)} 2 ${rowStep + 2}`,
    stroke: DIV_GRID.lineColor,
    strokeWidth: 2.2,
    fill: "none",
  };
  shapes.push(curveBracket);

  // Divisor digits
  for (let i = 0; i < divCols; i += 1) {
    const place = divCols - 1 - i;
    const d = meta.divisorStr[i];
    const x = divisorLeft + i * colStep;
    if (config.blankWholeDivisor || blankSet.has(`divs:${place}`)) {
      pushBlank(d, x, divdY, `div_s_${place}`);
    } else {
      pushDigit(d, x, divdY, `div_s_${place}`);
    }
  }

  // Dividend digits
  for (let i = 0; i < divdCols; i += 1) {
    const place = divdCols - 1 - i;
    const d = meta.dividendStr[i];
    const x = divdColX(i);
    if (config.blankWholeDividend || blankSet.has(`divd:${place}`)) {
      pushBlank(d, x, divdY, `div_d_${place}`);
    } else {
      pushDigit(d, x, divdY, `div_d_${place}`);
    }
  }

  let curY = divdY + rowStep;

  // Step-by-step subtraction rows
  if (config.showSteps && meta.steps.length > 0) {
    meta.steps.forEach((step, idx) => {
      const pLen = step.productStr.length;
      for (let i = 0; i < pLen; i += 1) {
        const colIdx = step.productRightCol - (pLen - 1 - i);
        pushDigit(step.productStr[i], divdColX(colIdx), curY, `div_st_p${idx}_${i}`);
      }
      curY += rowStep - 4;
      shapes.push({
        id: nextId(`div_st_line_${idx}`),
        type: "line",
        x: dividendLeft,
        y: curY,
        points: [0, 0, divdCols * colStep, 0],
        stroke: DIV_GRID.lineColor,
        strokeWidth: 1.6,
      });
      curY += 6;

      const bLen = step.bringDownStr.length;
      const isLast = idx === meta.steps.length - 1;
      for (let i = 0; i < bLen; i += 1) {
        const colIdx = step.bringDownRightCol - (bLen - 1 - i);
        const place = bLen - 1 - i;
        const d = step.bringDownStr[i];
        if (isLast && (config.resultDisplay === "blanks" || blankSet.has(`rem:${place}`))) {
          pushBlank(d, divdColX(colIdx), curY, `div_rem_${place}`);
        } else {
          pushDigit(d, divdColX(colIdx), curY, `div_st_b${idx}_${i}`);
        }
      }
      curY += rowStep;
    });
  }

  // Optional place-value vertical grid lines
  if (config.showGridLines) {
    const gridLines: LineShape[] = [];
    for (let c = 1; c <= divdCols; c += 1) {
      gridLines.push({
        id: nextId(`div_vline_${c}`),
        type: "line",
        x: dividendLeft + c * colStep,
        y: baseY,
        points: [0, 0, 0, curY - baseY],
        stroke: DIV_GRID.gridLineColor,
        strokeWidth: 1,
      });
    }
    shapes.unshift(...gridLines);
  }

  return {
    shapes,
    answers,
    quotient: meta.quotient,
    remainder: meta.remainder,
    width: totalWidth,
    height: curY - baseY,
  };
}
