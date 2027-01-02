import type { AnswerPanelBlock, VerticalArithmeticSlotRef } from "@modu/student-renderer";
import type { EditorShape, InputStyle, LineShape, RectShape, TextShape } from "../types/editorShape";

export type VerticalArithmeticOperator = "+" | "-";
export type VerticalCarryMode = "auto" | "all" | "none";
export type ArithmeticLayoutMode = "vertical" | "horizontal";
export type ArithmeticResultDisplay = "blanks" | "answer" | "symbols" | "custom" | "none";

export interface VerticalArithmeticConfig {
  operator: VerticalArithmeticOperator;
  mode?: ArithmeticLayoutMode;
  topNumber: string;
  bottomNumber: string;
  carryMode: VerticalCarryMode;
  includeAnswerBlanks: boolean;
  resultDisplay?: ArithmeticResultDisplay;
  customResult?: string;
  symbolSet?: "number" | "blank";
  showGridLines?: boolean;
  /** Per-digit blank keys like "top:0" (ones), "bot:1" (tens), "res:0" */
  blankKeys?: string[];
  labelPrefix?: string;
}

export interface VerticalArithmeticResult {
  shapes: EditorShape[];
  answers: Array<{ value: string; ref: string }>;
  resultNumber: number;
  carryCount: number;
  answerDigitCount: number;
  width: number;
  height: number;
}

const NUMBER_CIRCLED_SYMBOLS = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧"];

export const VERTICAL_GRID = {
  colStep: 38,
  boxSize: 30,
  digitFontSize: 28,
  symbolFontSize: 30,
  digitRowHeight: 36,
  rowGap: 42,
  carryToRow1: 38,
  row2ToLine: 44,
  lineToAnswer: 12,
  lineStrokeWidth: 2.2,
  fontFamily: '"Noto Sans KR", "Pretendard", sans-serif',
  textColor: "#0F172A",
  lineColor: "#0F172A",
  gridLineColor: "#CBD5E1",
  boxFill: "#FFFFFF",
  boxStroke: "#CBD5E1",
  boxStrokeWidth: 1.5,
  boxCornerRadius: 8,
} as const;

const DIGIT_INPUT_STYLE: InputStyle = {
  font_size_mode: "auto",
  font_size_adjust: 0,
  min_font_size: 14,
  max_font_size: 52,
  font_weight: 700,
  horizontal_align: "center",
  vertical_align: "middle",
  padding: 5,
  text_color: "#0F172A",
};

function sanitizeDigits(raw: string): string {
  return raw.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
}

export function computeVerticalArithmeticMeta(config: VerticalArithmeticConfig): {
  valid: boolean;
  error?: string;
  topDigits: string[];
  bottomDigits: string[];
  resultDigits: string[];
  resultNumber: number;
  carryByPlaceFromRight: Map<number, number>;
} {
  const topStr = sanitizeDigits(config.topNumber);
  const bottomStr = sanitizeDigits(config.bottomNumber);
  if (!topStr || !bottomStr) {
    return {
      valid: false,
      error: "윗수와 아랫수에 숫자를 입력해 주세요.",
      topDigits: [],
      bottomDigits: [],
      resultDigits: [],
      resultNumber: 0,
      carryByPlaceFromRight: new Map(),
    };
  }
  const top = Number(topStr);
  const bottom = Number(bottomStr);
  if (!Number.isSafeInteger(top) || !Number.isSafeInteger(bottom)) {
    return {
      valid: false,
      error: "올바른 자연수를 입력해 주세요.",
      topDigits: [],
      bottomDigits: [],
      resultDigits: [],
      resultNumber: 0,
      carryByPlaceFromRight: new Map(),
    };
  }
  if (config.operator === "-" && top < bottom) {
    return {
      valid: false,
      error: "뺄셈은 윗수가 아랫수보다 크거나 같아야 합니다.",
      topDigits: [],
      bottomDigits: [],
      resultDigits: [],
      resultNumber: 0,
      carryByPlaceFromRight: new Map(),
    };
  }

  const resultNumber = config.operator === "+" ? top + bottom : top - bottom;
  const topDigits = topStr.split("");
  const bottomDigits = bottomStr.split("");
  const resultDigits = String(resultNumber).split("");
  const carryByPlaceFromRight = new Map<number, number>();
  const maxOperandCols = Math.max(topDigits.length, bottomDigits.length);

  if (config.operator === "+") {
    let carry = 0;
    for (let place = 0; place < maxOperandCols; place += 1) {
      const a = place < topDigits.length ? Number(topDigits[topDigits.length - 1 - place]) : 0;
      const b = place < bottomDigits.length ? Number(bottomDigits[bottomDigits.length - 1 - place]) : 0;
      const sum = a + b + carry;
      carry = Math.floor(sum / 10);
      if (carry > 0 && place + 1 < maxOperandCols) {
        carryByPlaceFromRight.set(place + 1, carry);
      }
    }
  } else {
    let borrow = 0;
    for (let place = 0; place < maxOperandCols; place += 1) {
      const a = place < topDigits.length ? Number(topDigits[topDigits.length - 1 - place]) : 0;
      const b = place < bottomDigits.length ? Number(bottomDigits[bottomDigits.length - 1 - place]) : 0;
      if (a - borrow < b) {
        carryByPlaceFromRight.set(place + 1, 10);
        borrow = 1;
      } else {
        borrow = 0;
      }
    }
  }

  return {
    valid: true,
    topDigits,
    bottomDigits,
    resultDigits,
    resultNumber,
    carryByPlaceFromRight,
  };
}

export function buildVerticalArithmeticShapes(
  config: VerticalArithmeticConfig,
  baseId: string,
  originX: number,
  originY: number,
  startOrder = 0,
): VerticalArithmeticResult | null {
  const meta = computeVerticalArithmeticMeta(config);
  if (!meta.valid) return null;

  const { topDigits, bottomDigits, resultDigits, resultNumber, carryByPlaceFromRight } = meta;
  const mode: ArithmeticLayoutMode = config.mode ?? "vertical";
  const resultDisplay: ArithmeticResultDisplay =
    config.resultDisplay ?? (config.includeAnswerBlanks ? "blanks" : "none");
  const symbolSet = config.symbolSet ?? "number";
  const blankSet = new Set(config.blankKeys ?? []);
  const opChar = config.operator === "-" ? "−" : "+";

  const {
    colStep,
    boxSize,
    digitFontSize,
    symbolFontSize,
    digitRowHeight,
    rowGap,
    carryToRow1,
    row2ToLine,
    lineToAnswer,
    lineStrokeWidth,
    fontFamily,
    textColor,
    lineColor,
    gridLineColor,
    boxFill,
    boxStroke,
    boxStrokeWidth,
    boxCornerRadius,
  } = VERTICAL_GRID;

  const shapes: EditorShape[] = [];
  const answers: Array<{ value: string; ref: string }> = [];
  let order = startOrder;

  // Horizontal mode (e.g. 326 + 297 = □)
  if (mode === "horizontal") {
    const fontSize = 30;
    const digitW = 22;
    let curX = originX;

    const pushHText = (txt: string, w: number, suffix: string) => {
      shapes.push({
        id: `${baseId}_${suffix}`,
        type: "text",
        x: curX,
        y: originY + 2,
        width: w,
        height: 40,
        text: txt,
        fontSize,
        fontFamily,
        fill: textColor,
        align: "center",
        lineHeight: 1.25,
        semanticRole: "canvas",
      });
      curX += w;
    };

    const pushHBlank = (expected: string, suffix: string, w = 34, maxLen = 1) => {
      const id = `${baseId}_${suffix}`;
      shapes.push({
        id,
        type: "rect",
        x: curX + 2,
        y: originY + 3,
        width: w,
        height: 34,
        fill: boxFill,
        stroke: boxStroke,
        strokeWidth: boxStrokeWidth,
        cornerRadius: boxCornerRadius,
        interaction: {
          type: "input",
          role: "answer",
          value_type: maxLen === 1 ? "digit" : "integer",
          max_length: maxLen,
          include_in_submission: true,
          order: order++,
          group_id: "final_answer",
          auto_advance: maxLen === 1,
          keyboard: "number",
        },
        input_style: { ...DIGIT_INPUT_STYLE },
      });
      answers.push({ value: expected, ref: id });
      curX += w + 4;
    };

    const pushHNumber = (digits: string[], keyPrefix: "top" | "bot" | "res") => {
      const len = digits.length;
      const hasBlank = digits.some((_, idx) => blankSet.has(`${keyPrefix}:${len - 1 - idx}`));
      if (!hasBlank) {
        pushHText(digits.join(""), Math.max(26, len * digitW), keyPrefix);
        return;
      }
      digits.forEach((d, idx) => {
        const place = len - 1 - idx;
        if (blankSet.has(`${keyPrefix}:${place}`)) {
          pushHBlank(d, `${keyPrefix}_b${place}`, 30, 1);
        } else {
          pushHText(d, digitW, `${keyPrefix}_d${place}`);
        }
      });
    };

    const prefix = config.labelPrefix?.trim();
    if (prefix) {
      pushHText(prefix, Math.max(36, prefix.length * 18 + 8), "prefix");
      curX += 6;
    }

    pushHNumber(topDigits, "top");
    pushHText(opChar, 34, "op");
    pushHNumber(bottomDigits, "bot");

    if (resultDisplay === "answer") {
      pushHText("=", 34, "eq");
      pushHNumber(resultDigits, "res");
    } else if (resultDisplay === "blanks") {
      pushHText("=", 34, "eq");
      const resStr = resultDigits.join("");
      pushHBlank(resStr, "ans", Math.max(58, resStr.length * 22 + 16), resStr.length);
    } else if (resultDisplay === "symbols") {
      pushHText("=", 34, "eq");
      resultDigits.forEach((_, idx) => {
        const sym = symbolSet === "number" ? NUMBER_CIRCLED_SYMBOLS[idx] ?? "□" : "□";
        pushHText(sym, 30, `sym_${idx}`);
      });
    } else if (resultDisplay === "custom") {
      const customStr = sanitizeDigits(config.customResult ?? "") || resultDigits.join("");
      pushHText("=", 34, "eq");
      pushHText(customStr, Math.max(30, customStr.length * digitW), "res");
    }

    return {
      shapes,
      answers,
      resultNumber,
      carryCount: 0,
      answerDigitCount: answers.length,
      width: curX - originX,
      height: 46,
    };
  }

  // Vertical mode
  const maxOperandCols = Math.max(topDigits.length, bottomDigits.length);
  const customStr =
    resultDisplay === "custom" ? sanitizeDigits(config.customResult ?? "") || resultDigits.join("") : "";
  const resultCols = resultDisplay === "custom" ? customStr.length : resultDigits.length;
  const totalCols = Math.max(maxOperandCols + 1, resultCols);

  const carryPlaces: number[] = [];
  if (config.carryMode === "auto") {
    for (let place = maxOperandCols - 1; place >= 1; place -= 1) {
      if (carryByPlaceFromRight.has(place)) carryPlaces.push(place);
    }
  } else if (config.carryMode === "all") {
    for (let place = maxOperandCols - 1; place >= 1; place -= 1) {
      carryPlaces.push(place);
    }
  }

  const hasCarryRow = carryPlaces.length > 0;
  const carryY = originY;
  const row1Y = hasCarryRow ? originY + carryToRow1 : originY;
  const row2Y = row1Y + rowGap;
  const lineY = row2Y + row2ToLine;
  const ansY = lineY + lineToAnswer;
  const boxOffset = (colStep - boxSize) / 2;

  const colX = (colIndex: number) => originX + colIndex * colStep;
  const placeToCol = (placeFromRight: number) => totalCols - 1 - placeFromRight;

  const pushDigitText = (
    text: string,
    col: number,
    y: number,
    id: string,
    fontSize: number = digitFontSize,
  ) => {
    const shape: TextShape = {
      id,
      type: "text",
      x: colX(col),
      y,
      width: colStep,
      height: digitRowHeight,
      text,
      fontSize,
      fontFamily,
      fill: textColor,
      align: "center",
      lineHeight: 1.25,
      semanticRole: "canvas",
    };
    shapes.push(shape);
  };

  const pushInputBox = (expected: string, col: number, y: number, id: string) => {
    const rect: RectShape = {
      id,
      type: "rect",
      x: colX(col) + boxOffset,
      y,
      width: boxSize,
      height: boxSize,
      fill: boxFill,
      stroke: boxStroke,
      strokeWidth: boxStrokeWidth,
      cornerRadius: boxCornerRadius,
      interaction: {
        type: "input",
        role: "answer",
        value_type: "digit",
        max_length: 1,
        include_in_submission: true,
        order,
        group_id: "final_answer",
        auto_advance: true,
        keyboard: "number",
      },
      input_style: { ...DIGIT_INPUT_STYLE },
    };
    shapes.push(rect);
    answers.push({ value: expected, ref: id });
    order += 1;
  };

  // Optional prefix label like "(1)"
  const prefix = config.labelPrefix?.trim();
  if (prefix) {
    const prefixShape: TextShape = {
      id: `${baseId}_prefix`,
      type: "text",
      x: originX - 42,
      y: row1Y + 2,
      width: 38,
      height: digitRowHeight,
      text: prefix,
      fontSize: 22,
      fontFamily,
      fill: textColor,
      align: "left",
      lineHeight: 1.25,
      semanticRole: "canvas",
    };
    shapes.push(prefixShape);
  }

  // Carry / borrow boxes (left-to-right)
  for (const place of carryPlaces) {
    const col = placeToCol(place);
    const id = `${baseId}_carry_${place}`;
    const expected = carryByPlaceFromRight.get(place) ?? 1;
    pushInputBox(String(expected), col, carryY, id);
  }

  // Top operand digits
  topDigits.forEach((digit, idx) => {
    const place = topDigits.length - 1 - idx;
    const col = placeToCol(place);
    if (blankSet.has(`top:${place}`)) {
      pushInputBox(digit, col, row1Y + 2, `${baseId}_top_b${place}`);
    } else {
      pushDigitText(digit, col, row1Y, `${baseId}_top_${place}`);
    }
  });

  // Operator symbol
  const opCol = Math.max(0, totalCols - 1 - maxOperandCols);
  pushDigitText(opChar, opCol, row2Y, `${baseId}_op`);

  // Bottom operand digits
  bottomDigits.forEach((digit, idx) => {
    const place = bottomDigits.length - 1 - idx;
    const col = placeToCol(place);
    if (blankSet.has(`bot:${place}`)) {
      pushInputBox(digit, col, row2Y + 2, `${baseId}_bot_b${place}`);
    } else {
      pushDigitText(digit, col, row2Y, `${baseId}_bot_${place}`);
    }
  });

  // Crisp horizontal bar
  const width = totalCols * colStep;
  const lineShape: LineShape = {
    id: `${baseId}_line`,
    type: "line",
    x: originX,
    y: lineY,
    points: [0, 0, width, 0],
    stroke: lineColor,
    strokeWidth: lineStrokeWidth,
    semanticRole: "canvas",
  };
  shapes.push(lineShape);

  // Result row
  let answerDigitCount = 0;
  let bottomEdgeY = lineY + 4;

  if (resultDisplay === "blanks") {
    resultDigits.forEach((digit, idx) => {
      const place = resultDigits.length - 1 - idx;
      const col = placeToCol(place);
      pushInputBox(digit, col, ansY, `${baseId}_ans_${place}`);
      answerDigitCount += 1;
    });
    bottomEdgeY = ansY + boxSize + 4;
  } else if (resultDisplay === "answer") {
    resultDigits.forEach((digit, idx) => {
      const place = resultDigits.length - 1 - idx;
      const col = placeToCol(place);
      if (blankSet.has(`res:${place}`)) {
        pushInputBox(digit, col, ansY, `${baseId}_res_b${place}`);
        answerDigitCount += 1;
      } else {
        pushDigitText(digit, col, ansY - 2, `${baseId}_res_${place}`);
      }
    });
    bottomEdgeY = ansY + digitRowHeight;
  } else if (resultDisplay === "symbols") {
    resultDigits.forEach((_, idx) => {
      const place = resultDigits.length - 1 - idx;
      const col = placeToCol(place);
      const sym = symbolSet === "number" ? NUMBER_CIRCLED_SYMBOLS[idx] ?? "□" : "□";
      pushDigitText(sym, col, ansY - 2, `${baseId}_sym_${idx}`, symbolFontSize);
    });
    bottomEdgeY = ansY + digitRowHeight;
  } else if (resultDisplay === "custom") {
    customStr.split("").forEach((digit, idx) => {
      const place = customStr.length - 1 - idx;
      const col = placeToCol(place);
      pushDigitText(digit, col, ansY - 2, `${baseId}_res_${place}`);
    });
    bottomEdgeY = ansY + digitRowHeight;
  }

  // Optional place-value vertical guide lines behind digits
  if (config.showGridLines) {
    const gridLines: LineShape[] = [];
    const topY = row1Y - 4;
    for (let c = 1; c <= totalCols; c += 1) {
      gridLines.push({
        id: `${baseId}_vline_${c}`,
        type: "line",
        x: originX + c * colStep,
        y: topY,
        points: [0, 0, 0, bottomEdgeY - topY],
        stroke: gridLineColor,
        strokeWidth: 1,
        semanticRole: "canvas",
      });
    }
    shapes.unshift(...gridLines);
  }

  return {
    shapes,
    answers,
    resultNumber,
    carryCount: carryPlaces.length,
    answerDigitCount,
    width,
    height: bottomEdgeY - originY,
  };
}

export interface VerticalArithmeticPanelBlockResult {
  block: Extract<AnswerPanelBlock, { type: "vertical_arithmetic" }>;
  answers: Array<{ value: string; label?: string }>;
  resultNumber: number;
  carryCount: number;
  answerDigitCount: number;
}

/**
 * Builds an interactive DOM-based `vertical_arithmetic` AnswerPanelBlock
 * with carry/digit blank slots bound to `panel_input` answer indices.
 */
export function buildVerticalArithmeticPanelBlock(
  config: VerticalArithmeticConfig,
  startFieldIndex = 0,
): VerticalArithmeticPanelBlockResult | null {
  const meta = computeVerticalArithmeticMeta(config);
  if (!meta.valid) return null;

  const { topDigits, bottomDigits, resultDigits, resultNumber, carryByPlaceFromRight } = meta;
  const format = config.mode ?? "vertical";
  const resultDisplay: ArithmeticResultDisplay =
    config.resultDisplay ?? (config.includeAnswerBlanks ? "blanks" : "answer");
  const blankSet = new Set(config.blankKeys ?? []);
  const blankSlots: VerticalArithmeticSlotRef[] = [];
  const answers: Array<{ value: string; label?: string }> = [];

  let nextFieldIdx = startFieldIndex;
  const pushSlot = (key: string, answer: string, label: string, maxLength = 1) => {
    blankSlots.push({
      key,
      fieldIndex: nextFieldIdx,
      answer,
      maxLength,
    });
    answers.push({ value: answer, label });
    nextFieldIdx += 1;
  };

  const placeLabel = (place: number) =>
    ["일의 자리", "십의 자리", "백의 자리", "천의 자리", "만의 자리", "십만의 자리"][place] ?? `${place + 1}번째 자리`;

  let carryCount = 0;
  if (format === "vertical" && config.carryMode !== "none") {
    const maxOperandCols = Math.max(topDigits.length, bottomDigits.length);
    const carryPlaces: number[] = [];
    if (config.carryMode === "auto") {
      carryByPlaceFromRight.forEach((_, place) => carryPlaces.push(place));
    } else if (config.carryMode === "all") {
      for (let place = 1; place < maxOperandCols; place += 1) {
        carryPlaces.push(place);
      }
    }
    carryPlaces.sort((a, b) => b - a);
    for (const place of carryPlaces) {
      const val = String(carryByPlaceFromRight.get(place) ?? 0);
      const maxLen = config.operator === "-" ? Math.max(1, val.length) : 1;
      pushSlot(
        `carry:${place}`,
        val,
        `${config.operator === "-" ? "받아내림" : "받아올림"} (${placeLabel(place)})`,
        maxLen,
      );
      carryCount += 1;
    }
  }

  topDigits.forEach((digit, idx) => {
    const place = topDigits.length - 1 - idx;
    if (blankSet.has(`top:${place}`)) {
      pushSlot(`top:${place}`, digit, `${format === "vertical" ? "윗수" : "첫째 수"} (${placeLabel(place)})`);
    }
  });

  bottomDigits.forEach((digit, idx) => {
    const place = bottomDigits.length - 1 - idx;
    if (blankSet.has(`bot:${place}`)) {
      pushSlot(`bot:${place}`, digit, `${format === "vertical" ? "아랫수" : "둘째 수"} (${placeLabel(place)})`);
    }
  });

  let answerDigitCount = 0;
  if (resultDisplay === "blanks") {
    resultDigits.forEach((digit, idx) => {
      const place = resultDigits.length - 1 - idx;
      pushSlot(`res:${place}`, digit, `결과 (${placeLabel(place)})`);
      answerDigitCount += 1;
    });
  } else if (resultDisplay === "answer") {
    resultDigits.forEach((digit, idx) => {
      const place = resultDigits.length - 1 - idx;
      if (blankSet.has(`res:${place}`)) {
        pushSlot(`res:${place}`, digit, `결과 (${placeLabel(place)})`);
        answerDigitCount += 1;
      }
    });
  }

  const id = `blk_arith_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const block: Extract<AnswerPanelBlock, { type: "vertical_arithmetic" }> = {
    id,
    type: "vertical_arithmetic",
    operator: config.operator,
    top: topDigits.join(""),
    bottom: bottomDigits.join(""),
    result: String(resultNumber),
    showResult: resultDisplay === "answer",
    format,
    carryMode: config.carryMode,
    resultDisplay,
    ...(resultDisplay === "custom" && config.customResult?.trim()
      ? { customResult: config.customResult.trim() }
      : {}),
    ...(config.showGridLines ? { showGridLines: true } : {}),
    ...(config.labelPrefix?.trim() ? { labelPrefix: config.labelPrefix.trim() } : {}),
    ...(blankSlots.length > 0 ? { blankSlots } : {}),
  };

  return {
    block,
    answers,
    resultNumber,
    carryCount,
    answerDigitCount,
  };
}
