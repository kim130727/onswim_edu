import type { InteractiveWidgetSpec } from "./widgets/types";

export type StudentLocale = "ko" | "uk";

export interface ChoiceOption {
  label: string;
  value: string;
  choice_id?: string;
}

export interface AssignmentField {
  id: string;
  type: string;
  label?: string;
  unit?: string;
  maxLength: number | null;
  displayLength?: number | null;
  choices: ChoiceOption[];
}

export interface CanvasChoiceSpec {
  choice_id?: string;
  value?: string;
  label?: string;
  element_ids?: string[];
}

export interface FlowBlockSpec {
  id: string;
  element_ids: string[];
}

export type AnswerPanelColumns = "auto" | 1 | 2 | 3 | 4 | 5;

export interface AnswerPanelLayout {
  columns?: AnswerPanelColumns;
}

export interface VerticalArithmeticSlotRef {
  /** Cell key such as "carry:1", "top:0", "bot:1", "res:0" (place index from right: 0 = ones) */
  key: string;
  /** Index in item.fields / answers array */
  fieldIndex: number;
  /** Expected answer string (used for editor preview / metadata) */
  answer?: string;
  /** Max digits allowed in this cell (default 1; borrow carry "10" allows 2) */
  maxLength?: number;
}

export interface VerticalArithmeticPartialRowSpec {
  /** Interactive blank bound to item.fields[fieldIndex] */
  fieldIndex?: number;
  /** Static text/number when fieldIndex is omitted */
  value?: string;
  /** Expected answer string (used for editor preview / MCP shorthand) */
  answer?: string;
  /** Max digits allowed in this row (default 5) */
  maxLength?: number;
  /** Optional hint text (e.g. "7 + 2") */
  hint?: string;
}

export interface MathFlowNodeSpec {
  /** Static text/number shown when fieldIndex is omitted */
  value?: string;
  /** Interactive blank bound to item.fields[fieldIndex] */
  fieldIndex?: number;
  /** Expected answer string (used for editor preview / metadata) */
  answer?: string;
  /** Max digits allowed in this blank (default 6) */
  maxLength?: number;
  /** Visual node shape (default "pill") */
  shape?: "pill" | "box" | "circle";
}

export interface MathFlowStepSpec {
  /** Operator label shown on/above the arrow (e.g. "+278", "×3") */
  operator: string;
  /** Target node after the arrow */
  target: MathFlowNodeSpec;
}

export interface NumberBondSlotSpec {
  /** Static text/number shown when fieldIndex is omitted */
  value?: string;
  /** Interactive blank bound to item.fields[fieldIndex] */
  fieldIndex?: number;
  /** Expected answer string (used for editor preview / metadata) */
  answer?: string;
  /** Max digits allowed in this blank (default 6) */
  maxLength?: number;
}

export interface NumberBondCardSpec {
  /** Optional header badge such as "<보기>" or "(1)" */
  label?: string;
  /** Highlight card as an example */
  isExample?: boolean;
  /** Top-left cell */
  left: NumberBondSlotSpec;
  /** Top-right cell */
  right: NumberBondSlotSpec;
  /** Bottom combined cell */
  bottom: NumberBondSlotSpec;
}

export type AnswerPanelBlock =
  | {
      id: string;
      type: "math_box";
      text: string;
      title?: string;
      align?: "left" | "center";
      tone?: "neutral" | "mint" | "sky" | "amber";
    }
  | {
      id: string;
      type: "text";
      text: string;
      align?: "left" | "center";
    }
  | {
      id: string;
      type: "table";
      caption?: string;
      headers?: string[];
      rows: string[][];
    }
  | {
      id: string;
      type: "vertical_arithmetic";
      operator: "+" | "-" | "×";
      top: string;
      bottom: string;
      result?: string;
      showResult?: boolean;
      format?: "vertical" | "horizontal";
      carryMode?: "auto" | "all" | "none";
      resultDisplay?: "blanks" | "answer" | "symbols" | "custom" | "none";
      customResult?: string;
      showGridLines?: boolean;
      labelPrefix?: string;
      blankSlots?: VerticalArithmeticSlotRef[];
      partialRows?: VerticalArithmeticPartialRowSpec[];
      totalBlank?: VerticalArithmeticPartialRowSpec;
    }
  | {
      id: string;
      type: "number_line";
      min: number;
      max: number;
      step: number;
      highlights?: number[];
      label?: string;
    }
  | {
      id: string;
      type: "fraction_bar";
      denominator: number;
      numerator: number;
      label?: string;
      color?: string;
    }
  | {
      id: string;
      type: "math_flow";
      title?: string;
      start: MathFlowNodeSpec;
      steps: MathFlowStepSpec[];
    }
  | {
      id: string;
      type: "number_bond";
      title?: string;
      cards: NumberBondCardSpec[];
    }
  | {
      id: string;
      type: "widget";
      widget: InteractiveWidgetSpec;
      height?: number;
    };

export interface PresentationSpec {
  mode?: "canvas_slots" | "canvas_select" | "panel_input" | string;
  show_canvas?: boolean;
  canvas_bindings?: Record<string, number>;
  canvas_choices?: CanvasChoiceSpec[];
  flow_blocks?: FlowBlockSpec[];
  panel_layout?: AnswerPanelLayout;
  panel_blocks?: AnswerPanelBlock[];
  multi?: boolean;
  [key: string]: unknown;
}

export interface RendererElement {
  id?: string;
  type?: string;
  text?: string;
  source_ref?: string;
  href?: string;
  src?: string;
  d?: string;
  points?: unknown;
  width?: number | string;
  height?: number | string;
  attributes?: Record<string, unknown>;
  interaction?: Record<string, unknown>;
  input_style?: Record<string, unknown>;
  widget?: InteractiveWidgetSpec;
  refs?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RendererViewport {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  background?: string;
}

export interface RendererData {
  view_box?: RendererViewport;
  presentation_viewport?: RendererViewport;
  presentation_resolved?: boolean;
  field_bindings?: Record<string, number>;
  elements?: RendererElement[];
  [key: string]: unknown;
}

export interface StudentProblemContent {
  id?: number | string;
  problem_id?: string;
  title?: string;
  prompt?: string;
  revision?: string;
  language?: string;
  problem_type?: string;
  owner_name?: string;
  source_credit?: string;
  rights_note?: string;
  presentation?: PresentationSpec;
  input_schema?: {
    unit?: string;
    fields?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  };
  semantic_data?: Record<string, unknown>;
  renderer_data?: RendererData;
  layout_data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface AssignmentItemData {
  id: number;
  position: number;
  content: StudentProblemContent;
  draft_answer?: unknown;
  draft_updated_at?: string | null;
  submitted_answer?: unknown;
  last_submitted_at?: string | null;
  attempt_count: number;
  hint_total: number;
  revealed_hints: Array<Record<string, unknown>>;
  is_correct: boolean | null;
  answer?: unknown;
  solution?: Record<string, unknown>;
}

export interface NormalizedStudentItem {
  id: number | string;
  problemId: string;
  title: string;
  prompt: string;
  revision: string;
  language: string;
  problemType: string;
  ownerName: string;
  sourceCredit: string;
  rightsNote: string;
  presentation: PresentationSpec;
  canvasInputs: boolean;
  canvasSelect: boolean;
  canvasSelectMulti: boolean;
  canvasChoices: CanvasChoiceSpec[];
  showCanvas: boolean;
  panelLayout?: AnswerPanelLayout;
  panelBlocks: AnswerPanelBlock[];
  unit: string;
  fields: AssignmentField[];
  semantic: Record<string, unknown>;
  renderer: RendererData;
  layout: Record<string, unknown>;
  rawContent: StudentProblemContent;
}

export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface InputSlot {
  id: string;
  rect: RectBox;
  contributesToAnswer: boolean;
  maxLength: number;
  digitsOnly: boolean;
  operatorOnly: boolean;
  autoAdvance: boolean;
  order: number | null;
  placeholder: string | null;
  transform: string;
  inputStyle: Record<string, unknown>;
  signature: string;
}

export interface GradingResultModel {
  status: "correct" | "incorrect" | "saved" | "error";
  correct: boolean | null;
  message: string;
}
