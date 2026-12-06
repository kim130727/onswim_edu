import type { EditorShape, InputStyle, LineShape, RectShape, TextShape } from "../types/editorShape";

export type MultiplicationMode = "vertical" | "horizontal";

export type MultiplicationResultDisplay = "answer" | "blanks" | "symbols" | "custom" | "none";

export interface MultiplicationConfig {
  mode: MultiplicationMode;
  topNumber: string;
  bottomNumber: string;
  showPartialProducts: boolean;
  showGridLines: boolean;
  highlightRowIndex: number | null; // 0-based index into partial products
  highlightColor: string;
  resultDisplay: MultiplicationResultDisplay;
  customResult: string;
  symbolSet: "number" | "blank";
  /** Per-digit blank keys like "top:0" (ones), "top:1" (tens), "bot:0", "res:0", "p0:1" */
  blankKeys?: string[];
  labelPrefix?: string;
}

export interface PartialProductRow {
  value: number;
  digits: string;
  explanation: string;
}

export interface MultiplicationMeta {
  valid: boolean;
  error?: string;
  topStr: string;
  bottomStr: string;
  resultNumber: number;
  resultStr: string;
  partialRows: PartialProductRow[];
  totalCols: number;
}

export interface MultiplicationBuildResult {
  shapes: EditorShape[];
  answers: Array<{ value: string; ref: string }>;
  resultNumber: number;
  width: number;
  height: number;
}

export const MULTIPLICATION_HIGHLIGHT_COLORS = [
  { id: "pink", label: "핑크", color: "#F7C5D6" },
  { id: "peach", label: "살구", color: "#F1C4B2" },
  { id: "yellow", label: "노랑", color: "#FEF08A" },
  { id: "sky", label: "하늘", color: "#BAE6FD" },
  { id: "mint", label: "민트", color: "#BBF7D0" },
] as const;

const NUMBER_CIRCLED_SYMBOLS = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧"];

const MULT_GRID = {
  colStep: 36,
  rowStep: 42,
  digitFontSize: 28,
  symbolFontSize: 30,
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
  const cleaned = raw.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
  return cleaned;
}

export function computeMultiplicationMeta(config: MultiplicationConfig): MultiplicationMeta {
  const topStr = sanitizeInt(config.topNumber);
  const bottomStr = sanitizeInt(config.bottomNumber);
  if (!topStr || !bottomStr) {
    return {
      valid: false,
      error: "곱하는 두 수를 입력해 주세요.",
      topStr,
      bottomStr,
      resultNumber: 0,
      resultStr: "",
      partialRows: [],
      totalCols: 4,
    };
  }
  const top = Number(topStr);
  const bottom = Number(bottomStr);
  if (!Number.isSafeInteger(top) || !Number.isSafeInteger(bottom)) {
    return {
      valid: false,
      error: "입력한 수가 너무 큽니다.",
      topStr,
      bottomStr,
      resultNumber: 0,
      resultStr: "",
      partialRows: [],
      totalCols: 4,
    };
  }

  const resultNumber = top * bottom;
  const resultStr = String(resultNumber);
  const partialRows: PartialProductRow[] = [];

  if (bottomStr.length === 1) {
    // Decompose multiplicand by place value (e.g. 869 × 4 -> 9×4=36, 60×4=240, 800×4=3200)
    const len = topStr.length;
    for (let i = 0; i < len; i += 1) {
      const digit = Number(topStr[len - 1 - i]);
      const place = 10 ** i;
      const val = digit * place * bottom;
      if (digit === 0 && len > 1) continue;
      partialRows.push({
        value: val,
        digits: String(val),
        explanation: `${digit * place} × ${bottom}`,
      });
    }
  } else {
    // Decompose multiplier by place value (e.g. 24 × 13 -> 24×3=72, 24×10=240)
    const len = bottomStr.length;
    for (let i = 0; i < len; i += 1) {
      const digit = Number(bottomStr[len - 1 - i]);
      const place = 10 ** i;
      const val = top * digit * place;
      if (digit === 0 && len > 1) continue;
      partialRows.push({
        value: val,
        digits: String(val),
        explanation: `${top} × ${digit * place}`,
      });
    }
  }

  const customLen = config.resultDisplay === "custom" ? sanitizeInt(config.customResult).length : 0;
  const maxDigits = Math.max(
    topStr.length,
    bottomStr.length,
    resultStr.length,
    customLen,
    ...partialRows.map((r) => r.digits.length),
  );
  // +1 column on the left for the × sign
  const totalCols = Math.max(3, maxDigits + 1);

  return {
    valid: true,
    topStr,
    bottomStr,
    resultNumber,
    resultStr,
    partialRows,
    totalCols,
  };
}

export function buildMultiplicationShapes(
  config: MultiplicationConfig,
  origin: { x: number; y: number },
  nextId: (prefix: string) => string,
): MultiplicationBuildResult {
  const meta = computeMultiplicationMeta(config);
  const shapes: EditorShape[] = [];
  const answers: Array<{ value: string; ref: string }> = [];
  if (!meta.valid) {
    return { shapes, answers, resultNumber: 0, width: 0, height: 0 };
  }

  const prefixText = (config.labelPrefix ?? "").trim();
  const baseX = origin.x;
  const baseY = origin.y;
  const blankSet = new Set(config.blankKeys ?? []);
  let answerOrder = 0;

  // Mode 4: Horizontal expression (e.g. 54 × 80  or  5□ × 80 = □)
  if (config.mode === "horizontal") {
    const fontSize = 32;
    const digitW = 24;
    const boxSize = 34;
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
        fontFamily: MULT_GRID.fontFamily,
        fill: MULT_GRID.textColor,
        align: "center",
        lineHeight: 1.25,
        sourceKind: "text",
      });
      curX += w;
    };

    const pushHBlank = (expected: string, idPrefix: string, w = boxSize, maxLen = 1) => {
      const bid = nextId(idPrefix);
      shapes.push({
        id: bid,
        type: "rect",
        x: curX + 2,
        y: baseY + 3,
        width: w,
        height: 36,
        fill: MULT_GRID.blankFill,
        stroke: MULT_GRID.blankStroke,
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

    const pushHNumber = (numStr: string, keyPrefix: "top" | "bot" | "res") => {
      const len = numStr.length;
      const hasDigitBlank = Array.from({ length: len }, (_, idx) => blankSet.has(`${keyPrefix}:${len - 1 - idx}`)).some(Boolean);
      if (!hasDigitBlank) {
        pushHText(numStr, Math.max(26, len * digitW), `mult_${keyPrefix}`);
        return;
      }
      for (let i = 0; i < len; i += 1) {
        const place = len - 1 - i;
        const d = numStr[i];
        if (blankSet.has(`${keyPrefix}:${place}`)) {
          pushHBlank(d, `mult_${keyPrefix}_b${place}`, 30, 1);
        } else {
          pushHText(d, digitW, `mult_${keyPrefix}_d${place}`);
        }
      }
    };

    if (prefixText) {
      pushHText(prefixText, Math.max(36, prefixText.length * 18 + 8), "mult_prefix");
      curX += 6;
    }
    pushHNumber(meta.topStr, "top");
    pushHText("×", 34, "mult_op");
    pushHNumber(meta.bottomStr, "bot");

    if (config.resultDisplay === "answer") {
      pushHText("=", 34, "mult_eq");
      pushHNumber(meta.resultStr, "res");
    } else if (config.resultDisplay === "symbols") {
      pushHText("=", 34, "mult_eq");
      const count = meta.resultStr.length;
      for (let i = 0; i < count; i += 1) {
        const sym =
          config.symbolSet === "number"
            ? NUMBER_CIRCLED_SYMBOLS[i] ?? "□"
            : "□";
        pushHText(sym, 30, `mult_sym_${i}`);
      }
    } else if (config.resultDisplay === "custom" && sanitizeInt(config.customResult)) {
      pushHText("=", 34, "mult_eq");
      pushHText(sanitizeInt(config.customResult), Math.max(32, sanitizeInt(config.customResult).length * digitW), "mult_res");
    } else if (config.resultDisplay === "blanks") {
      pushHText("=", 34, "mult_eq");
      pushHBlank(meta.resultStr, "mult_ans", Math.max(58, meta.resultStr.length * 22 + 16), meta.resultStr.length);
    }

    return { shapes, answers, resultNumber: meta.resultNumber, width: curX - baseX, height: 48 };
  }

  // Vertical mode (with optional partial products, grid lines, and unified result display)
  const colStep = MULT_GRID.colStep;
  const rowStep = MULT_GRID.rowStep;
  const cols = meta.totalCols;
  const gridLeft = baseX + (prefixText ? 44 : 0);
  const gridWidth = cols * colStep;
  const colX = (colFromRight: number) => gridLeft + (cols - 1 - colFromRight) * colStep;

  const pushDigit = (digit: string, colFromRight: number, y: number, idPrefix: string, fontSize: number = MULT_GRID.digitFontSize) => {
    const t: TextShape = {
      id: nextId(idPrefix),
      type: "text",
      x: colX(colFromRight),
      y,
      width: colStep,
      height: 36,
      text: digit,
      fontSize,
      fontFamily: MULT_GRID.fontFamily,
      fill: MULT_GRID.textColor,
      align: "center",
      lineHeight: 1.25,
      sourceKind: "text",
    };
    shapes.push(t);
  };

  const pushBlankBox = (expectedDigit: string, colFromRight: number, y: number, idPrefix: string) => {
    const boxId = nextId(idPrefix);
    const boxX = colX(colFromRight) + (colStep - MULT_GRID.boxSize) / 2;
    const box: RectShape = {
      id: boxId,
      type: "rect",
      x: boxX,
      y: y + 3,
      width: MULT_GRID.boxSize,
      height: MULT_GRID.boxSize,
      fill: MULT_GRID.blankFill,
      stroke: MULT_GRID.blankStroke,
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
    answers.push({ value: expectedDigit, ref: boxId });
  };

  const pushNumberRow = (digits: string, y: number, idPrefix: string, blankRowKey?: string) => {
    const len = digits.length;
    for (let i = 0; i < len; i += 1) {
      const place = len - 1 - i;
      const d = digits[i];
      if (blankRowKey && blankSet.has(`${blankRowKey}:${place}`)) {
        pushBlankBox(d, place, y, `${idPrefix}_b${place}`);
      } else {
        pushDigit(d, place, y, `${idPrefix}_p${place}`);
      }
    }
  };

  let hlineIndex = 0;
  const pushHLine = (y: number, strokeWidth = 2) => {
    const line: LineShape = {
      id: nextId(`mult_hline_${hlineIndex++}`),
      type: "line",
      x: gridLeft,
      y,
      points: [0, 0, gridWidth, 0],
      stroke: MULT_GRID.lineColor,
      strokeWidth,
    };
    shapes.push(line);
  };

  if (prefixText) {
    shapes.push({
      id: nextId("mult_prefix"),
      type: "text",
      x: baseX,
      y: baseY + 6,
      width: 40,
      height: 34,
      text: prefixText,
      fontSize: 22,
      fontFamily: MULT_GRID.fontFamily,
      fill: MULT_GRID.textColor,
      align: "left",
      lineHeight: 1.25,
      sourceKind: "text",
    });
  }

  let curY = baseY + 4;
  // Row 0: topNumber
  pushNumberRow(meta.topStr, curY, "mult_top", "top");
  curY += rowStep;

  // Row 1: × + bottomNumber
  pushDigit("×", cols - 1, curY - 1, "mult_op", 30);
  pushNumberRow(meta.bottomStr, curY, "mult_bot", "bot");
  curY += rowStep - 2;

  // First horizontal bar
  pushHLine(curY, 2);
  curY += 10;

  // Partial product rows (if enabled)
  if (config.showPartialProducts && meta.partialRows.length > 0) {
    meta.partialRows.forEach((row, idx) => {
      if (config.highlightRowIndex === idx) {
        const len = row.digits.length;
        const rectLeft = colX(len - 1) + 2;
        const rectW = len * colStep - 4;
        const hiRect: RectShape = {
          id: nextId("mult_hi"),
          type: "rect",
          x: rectLeft,
          y: curY - 3,
          width: rectW,
          height: rowStep - 4,
          fill: config.highlightColor || MULTIPLICATION_HIGHLIGHT_COLORS[0].color,
          stroke: "#64748B",
          strokeWidth: 1.5,
          cornerRadius: 8,
        };
        shapes.push(hiRect);
      }
      pushNumberRow(row.digits, curY, `mult_p${idx}`, `p${idx}`);
      curY += rowStep;
    });
    pushHLine(curY - 2, 2);
    curY += 10;
  }

  // Final result row
  if (config.resultDisplay === "symbols") {
    const count = meta.resultStr.length;
    for (let i = 0; i < count; i += 1) {
      const sym =
        config.symbolSet === "number"
          ? NUMBER_CIRCLED_SYMBOLS[i] ?? "□"
          : "□";
      pushDigit(sym, count - 1 - i, curY, `mult_sym_${i}`, MULT_GRID.symbolFontSize);
    }
    curY += rowStep + 4;
  } else if (config.resultDisplay === "blanks") {
    const count = meta.resultStr.length;
    for (let i = 0; i < count; i += 1) {
      const colFromRight = count - 1 - i;
      const digit = meta.resultStr[i];
      const boxId = nextId(`mult_ans_${i}`);
      const boxX = colX(colFromRight) + (colStep - MULT_GRID.boxSize) / 2;
      const box: RectShape = {
        id: boxId,
        type: "rect",
        x: boxX,
        y: curY + 2,
        width: MULT_GRID.boxSize,
        height: MULT_GRID.boxSize,
        fill: MULT_GRID.blankFill,
        stroke: MULT_GRID.blankStroke,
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
      answers.push({ value: digit, ref: boxId });
    }
    curY += rowStep + 4;
  } else if (config.resultDisplay === "custom") {
    const customStr = sanitizeInt(config.customResult) || meta.resultStr;
    pushNumberRow(customStr, curY, "mult_res");
    curY += rowStep + 4;
  } else if (config.resultDisplay === "answer") {
    pushNumberRow(meta.resultStr, curY, "mult_res", "res");
    curY += rowStep + 4;
  }

  if (config.showGridLines) {
    pushHLine(curY - 2, 1.5);
    // Vertical place-value guide lines behind everything (prepend so digits/highlight sit on top)
    const gridLines: LineShape[] = [];
    for (let c = 1; c <= cols; c += 1) {
      const gx = gridLeft + c * colStep;
      gridLines.push({
        id: nextId(`mult_vline_${c}`),
        type: "line",
        x: gx,
        y: baseY,
        points: [0, 0, 0, curY - 2 - baseY],
        stroke: MULT_GRID.gridLineColor,
        strokeWidth: 1,
      });
    }
    shapes.unshift(...gridLines);
  }

  return {
    shapes,
    answers,
    resultNumber: meta.resultNumber,
    width: (prefixText ? 44 : 0) + gridWidth,
    height: curY - baseY,
  };
}
