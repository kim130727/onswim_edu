import type { EditorShape, InputStyle, LineShape, RectShape, TextShape } from "../types/editorShape";

export type VerticalArithmeticOperator = "+" | "-";
export type VerticalCarryMode = "auto" | "all" | "none";

export interface VerticalArithmeticConfig {
  operator: VerticalArithmeticOperator;
  topNumber: string;
  bottomNumber: string;
  carryMode: VerticalCarryMode;
  includeAnswerBlanks: boolean;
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

export const VERTICAL_GRID = {
  colStep: 34,
  boxSize: 26,
  digitFontSize: 28,
  digitRowHeight: 36,
  rowGap: 40,
  carryToRow1: 34,
  row2ToLine: 42,
  lineToAnswer: 12,
  lineStrokeWidth: 2,
  fontFamily: '"Noto Sans KR", sans-serif',
  textColor: "#202124",
  lineColor: "#111827",
  boxStroke: "#111827",
  boxStrokeWidth: 1.2,
} as const;

const DIGIT_INPUT_STYLE: InputStyle = {
  font_size_mode: "auto",
  font_size_adjust: 0,
  min_font_size: 14,
  max_font_size: 52,
  font_weight: 700,
  horizontal_align: "center",
  vertical_align: "middle",
  padding: 6,
  text_color: "#222222",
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
  const maxOperandCols = Math.max(topDigits.length, bottomDigits.length);
  // Operator sits one column left of the widest operand (which aligns with the extra carry digit column when result is wider).
  const totalCols = Math.max(maxOperandCols + 1, resultDigits.length);
  const {
    colStep,
    boxSize,
    digitFontSize,
    digitRowHeight,
    rowGap,
    carryToRow1,
    row2ToLine,
    lineToAnswer,
    lineStrokeWidth,
    fontFamily,
    textColor,
    lineColor,
    boxStroke,
    boxStrokeWidth,
  } = VERTICAL_GRID;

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

  const shapes: EditorShape[] = [];
  const answers: Array<{ value: string; ref: string }> = [];
  let order = startOrder;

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
    const rect: RectShape = {
      id,
      type: "rect",
      x: colX(col) + boxOffset,
      y: carryY,
      width: boxSize,
      height: boxSize,
      fill: "#ffffff",
      stroke: boxStroke,
      strokeWidth: boxStrokeWidth,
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
    answers.push({ value: String(expected), ref: id });
    order += 1;
  }

  // Top operand digits (one centered TextShape per place value)
  topDigits.forEach((digit, idx) => {
    const place = topDigits.length - 1 - idx;
    const col = placeToCol(place);
    const digitShape: TextShape = {
      id: `${baseId}_top_${place}`,
      type: "text",
      x: colX(col),
      y: row1Y,
      width: colStep,
      height: digitRowHeight,
      text: digit,
      fontSize: digitFontSize,
      fontFamily,
      fill: textColor,
      align: "center",
      lineHeight: 1.25,
      semanticRole: "canvas",
    };
    shapes.push(digitShape);
  });

  // Operator symbol
  const opCol = Math.max(0, totalCols - 1 - maxOperandCols);
  const opShape: TextShape = {
    id: `${baseId}_op`,
    type: "text",
    x: colX(opCol),
    y: row2Y,
    width: colStep,
    height: digitRowHeight,
    text: config.operator === "-" ? "−" : "+",
    fontSize: digitFontSize,
    fontFamily,
    fill: textColor,
    align: "center",
    lineHeight: 1.25,
    semanticRole: "canvas",
  };
  shapes.push(opShape);

  // Bottom operand digits
  bottomDigits.forEach((digit, idx) => {
    const place = bottomDigits.length - 1 - idx;
    const col = placeToCol(place);
    const digitShape: TextShape = {
      id: `${baseId}_bot_${place}`,
      type: "text",
      x: colX(col),
      y: row2Y,
      width: colStep,
      height: digitRowHeight,
      text: digit,
      fontSize: digitFontSize,
      fontFamily,
      fill: textColor,
      align: "center",
      lineHeight: 1.25,
      semanticRole: "canvas",
    };
    shapes.push(digitShape);
  });

  // Crisp horizontal line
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

  // Answer digit boxes (left-to-right)
  if (config.includeAnswerBlanks) {
    resultDigits.forEach((digit, idx) => {
      const place = resultDigits.length - 1 - idx;
      const col = placeToCol(place);
      const id = `${baseId}_ans_${place}`;
      const rect: RectShape = {
        id,
        type: "rect",
        x: colX(col) + boxOffset,
        y: ansY,
        width: boxSize,
        height: boxSize,
        fill: "#ffffff",
        stroke: boxStroke,
        strokeWidth: boxStrokeWidth,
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
      answers.push({ value: digit, ref: id });
      order += 1;
    });
  }

  const height = (config.includeAnswerBlanks ? ansY + boxSize : lineY + 4) - originY;
  return {
    shapes,
    answers,
    resultNumber,
    carryCount: carryPlaces.length,
    answerDigitCount: config.includeAnswerBlanks ? resultDigits.length : 0,
    width,
    height,
  };
}
