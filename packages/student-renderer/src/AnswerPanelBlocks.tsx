import React from "react";
import "./AnswerPanelBlocks.css";
import { InlineMathText } from "./inlineMath";
import type {
  AnswerPanelBlock,
  MathFlowNodeSpec,
  NumberBondSlotSpec,
  VerticalArithmeticSlotRef,
} from "./types";
import { InteractiveWidgetHost } from "./widgets/InteractiveWidgetHost";
import type { WidgetInteractionState } from "./widgets/types";

export interface AnswerPanelBlocksProps {
  blocks: AnswerPanelBlock[];
  interactive?: boolean;
  values?: readonly unknown[];
  activeFieldIndex?: number | null;
  onFieldChange?: (fieldIndex: number, nextValue: string) => void;
  onFocusField?: (fieldIndex: number | null) => void;
  onWidgetStateChange?: (elementId: string, state: WidgetInteractionState) => void;
}

export function collectClaimedFieldIndices(blocks: readonly AnswerPanelBlock[]): Set<number> {
  const claimed = new Set<number>();
  const addField = (idx: unknown) => {
    if (typeof idx === "number" && Number.isInteger(idx) && idx >= 0) {
      claimed.add(idx);
    }
  };
  for (const block of blocks) {
    if (block.type === "vertical_arithmetic") {
      if (Array.isArray(block.blankSlots)) {
        for (const slot of block.blankSlots) {
          addField(slot.fieldIndex);
        }
      }
      for (const row of block.partialRows ?? []) {
        addField(row.fieldIndex);
      }
      addField(block.totalBlank?.fieldIndex);
    } else if (block.type === "math_flow") {
      addField(block.start?.fieldIndex);
      for (const step of block.steps ?? []) {
        addField(step.target?.fieldIndex);
      }
    } else if (block.type === "number_bond") {
      for (const card of block.cards ?? []) {
        addField(card.left?.fieldIndex);
        addField(card.right?.fieldIndex);
        addField(card.bottom?.fieldIndex);
      }
    }
  }
  return claimed;
}

const CIRCLED_NUMBERS = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧"];

function renderArithBlankCell(
  slot: VerticalArithmeticSlotRef,
  isCarry: boolean,
  opts: {
    interactive: boolean;
    values?: readonly unknown[];
    activeFieldIndex?: number | null;
    onFieldChange?: (fieldIndex: number, nextValue: string) => void;
    onFocusField?: (fieldIndex: number | null) => void;
  },
) {
  const maxLen = slot.maxLength ?? 1;
  if (opts.onFieldChange) {
    const current = String(opts.values?.[slot.fieldIndex] ?? "");
    const isActive = opts.interactive && opts.activeFieldIndex === slot.fieldIndex;
    return (
      <input
        type="text"
        inputMode="none"
        className={`mm-arith-blank${isCarry ? " is-carry" : ""}${maxLen > 1 ? " is-wide" : ""}${isActive ? " is-active" : ""}${current ? " is-filled" : ""}`}
        style={maxLen > 1 ? { width: `${Math.max(3.6, maxLen * 0.95 + 1.3)}em` } : undefined}
        data-testid={`assignment-answer-${slot.fieldIndex}`}
        data-keypad-open={isActive}
        aria-label={isCarry ? `받아올림 빈칸 ${slot.fieldIndex + 1}` : `빈칸 ${slot.fieldIndex + 1}`}
        disabled={!opts.interactive}
        value={current}
        maxLength={maxLen}
        onFocus={() => opts.onFocusField?.(slot.fieldIndex)}
        onClick={() => opts.onFocusField?.(slot.fieldIndex)}
        onKeyDown={(event) => {
          if (event.key === "Escape") opts.onFocusField?.(null);
        }}
        onChange={(event) => {
          const cleaned = event.target.value.replace(/[^0-9]/g, "").slice(0, maxLen);
          opts.onFieldChange?.(slot.fieldIndex, cleaned);
        }}
      />
    );
  }
  return (
    <span
      className={`mm-arith-blank-preview${isCarry ? " is-carry" : ""}${maxLen > 1 ? " is-wide" : ""}`}
      style={maxLen > 1 ? { width: `${Math.max(3.6, maxLen * 0.95 + 1.3)}em` } : undefined}
      title={slot.answer ? `정답: ${slot.answer}` : "빈칸"}
    >
      {slot.answer ?? ""}
    </span>
  );
}

function renderVerticalArithmetic(
  block: Extract<AnswerPanelBlock, { type: "vertical_arithmetic" }>,
  opts: {
    interactive: boolean;
    values?: readonly unknown[];
    activeFieldIndex?: number | null;
    onFieldChange?: (fieldIndex: number, nextValue: string) => void;
    onFocusField?: (fieldIndex: number | null) => void;
  },
) {
  const topChars = Array.from(block.top.trim());
  const bottomChars = Array.from(block.bottom.trim());
  const rawResult = (block.result ?? "").trim();
  const resultChars = rawResult ? Array.from(rawResult) : [];
  const slotMap = new Map<string, VerticalArithmeticSlotRef>();
  for (const slot of block.blankSlots ?? []) {
    slotMap.set(slot.key, slot);
  }
  const opChar = block.operator === "-" ? "−" : block.operator;
  const resultDisplay = block.resultDisplay ?? (block.showResult ? "answer" : slotMap.size > 0 ? "blanks" : "none");

  if (block.format === "horizontal") {
    const renderNumberChars = (chars: string[], prefix: "top" | "bot" | "res") =>
      chars.map((ch, idx) => {
        const place = chars.length - 1 - idx;
        const slot = slotMap.get(`${prefix}:${place}`);
        if (slot) {
          return (
            <React.Fragment key={`${prefix}-${place}`}>
              {renderArithBlankCell(slot, false, opts)}
            </React.Fragment>
          );
        }
        return (
          <span key={`${prefix}-${place}`} className="mm-arith-h-digit">
            {ch}
          </span>
        );
      });

    const resSlots = Array.from(slotMap.entries())
      .filter(([key]) => key.startsWith("res:"))
      .map(([key, slot]) => ({ place: Number(key.slice(4)), slot }))
      .sort((a, b) => b.place - a.place);

    return (
      <div className="mm-panel-block-vertical-arith-wrap">
        <div
          className="mm-panel-block-horiz-arith"
          aria-label={`${block.top} ${block.operator} ${block.bottom}`}
        >
          {block.labelPrefix ? <span className="mm-arith-prefix">{block.labelPrefix}</span> : null}
          <span className="mm-arith-h-group">{renderNumberChars(topChars, "top")}</span>
          <span className="mm-arith-h-op">{opChar}</span>
          <span className="mm-arith-h-group">{renderNumberChars(bottomChars, "bot")}</span>
          {resultDisplay !== "none" ? (
            <>
              <span className="mm-arith-h-op">=</span>
              <span className="mm-arith-h-group">
                {resultDisplay === "blanks" && resSlots.length > 0
                  ? resSlots.map(({ place, slot }) => (
                      <React.Fragment key={`res-${place}`}>
                        {renderArithBlankCell(slot, false, opts)}
                      </React.Fragment>
                    ))
                  : resultDisplay === "symbols"
                    ? (resultChars.length ? resultChars : ["", ""]).map((_, i) => (
                        <span key={`sym-${i}`} className="mm-arith-symbol">
                          {CIRCLED_NUMBERS[i] ?? "○"}
                        </span>
                      ))
                    : resultDisplay === "custom"
                      ? <span>{block.customResult ?? ""}</span>
                      : renderNumberChars(resultChars, "res")}
              </span>
            </>
          ) : null}
        </div>
      </div>
    );
  }

  const carryPlaces = Array.from(slotMap.keys())
    .filter((key) => key.startsWith("carry:"))
    .map((key) => Number(key.slice(6)))
    .filter((n) => Number.isInteger(n) && n >= 0);
  const resPlaces = Array.from(slotMap.keys())
    .filter((key) => key.startsWith("res:"))
    .map((key) => Number(key.slice(4)))
    .filter((n) => Number.isInteger(n) && n >= 0);
  const customChars = resultDisplay === "custom" ? Array.from((block.customResult ?? "").trim()) : [];
  const showResultRow =
    resultDisplay === "blanks"
      ? resPlaces.length > 0 || resultChars.length > 0
      : resultDisplay === "answer"
        ? resultChars.length > 0
        : resultDisplay === "symbols"
          ? resultChars.length > 0
          : resultDisplay === "custom"
            ? customChars.length > 0
            : Boolean(block.showResult && resultChars.length > 0);

  const maxCarryCol = carryPlaces.length ? Math.max(...carryPlaces) + 1 : 0;
  const maxResSlotCol = resPlaces.length ? Math.max(...resPlaces) + 1 : 0;
  const cols = Math.max(
    topChars.length,
    bottomChars.length,
    showResultRow ? Math.max(resultChars.length, customChars.length, maxResSlotCol) : 0,
    maxCarryCol,
    2,
  );

  const padLeft = (chars: string[]) => [
    ...Array.from({ length: cols - chars.length }, () => ""),
    ...chars,
  ];

  const topPadded = padLeft(topChars);
  const bottomPadded = padLeft(bottomChars);
  const resultPadded = resultChars.length ? padLeft(resultChars) : Array.from({ length: cols }, () => "");
  const customPadded = customChars.length ? padLeft(customChars) : Array.from({ length: cols }, () => "");
  const hasCarryRow = carryPlaces.length > 0;

  return (
    <div className="mm-panel-block-vertical-arith-wrap">
      {block.labelPrefix ? <span className="mm-arith-prefix">{block.labelPrefix}</span> : null}
      <div
        className={`mm-panel-block-vertical-arith${block.showGridLines ? " has-grid-lines" : ""}${slotMap.size > 0 ? " has-interactive-blanks" : ""}`}
        style={{ "--arith-cols": cols } as React.CSSProperties}
        aria-label={`${block.top} ${block.operator} ${block.bottom}`}
      >
        {hasCarryRow ? (
          <>
            <span className="arith-cell arith-op-col" aria-hidden="true" />
            {Array.from({ length: cols }, (_, colIdx) => {
              const place = cols - 1 - colIdx;
              const slot = slotMap.get(`carry:${place}`);
              return (
                <span key={`c-${place}`} className="arith-cell arith-carry-cell">
                  {slot ? renderArithBlankCell(slot, true, opts) : null}
                </span>
              );
            })}
          </>
        ) : null}

        <span className="arith-cell arith-op-col" aria-hidden="true" />
        {topPadded.map((ch, colIdx) => {
          const place = cols - 1 - colIdx;
          const slot = slotMap.get(`top:${place}`);
          return (
            <span key={`t-${place}`} className="arith-cell">
              {slot ? renderArithBlankCell(slot, false, opts) : ch}
            </span>
          );
        })}

        <span className="arith-cell arith-op-col arith-op">{opChar}</span>
        {bottomPadded.map((ch, colIdx) => {
          const place = cols - 1 - colIdx;
          const slot = slotMap.get(`bot:${place}`);
          return (
            <span key={`b-${place}`} className="arith-cell">
              {slot ? renderArithBlankCell(slot, false, opts) : ch}
            </span>
          );
        })}

        <span className="arith-rule" aria-hidden="true" />

        {block.partialRows && block.partialRows.length > 0 ? (
          <>
            {block.partialRows.map((row, idx) => (
              <React.Fragment key={`pr-${idx}`}>
                <span className="arith-cell arith-op-col" aria-hidden="true" />
                <span className="arith-partial-row-cell" style={{ gridColumn: `2 / span ${cols}` }}>
                  {renderDiagramBlankInput(
                    { ...row, maxLength: row.maxLength ?? 5 },
                    opts,
                    "arith-partial-blank",
                  )}
                </span>
              </React.Fragment>
            ))}
            {block.totalBlank ? (
              <>
                <span className="arith-rule" aria-hidden="true" />
                <span className="arith-cell arith-op-col" aria-hidden="true" />
                <span className="arith-partial-row-cell" style={{ gridColumn: `2 / span ${cols}` }}>
                  {renderDiagramBlankInput(
                    { ...block.totalBlank, maxLength: block.totalBlank.maxLength ?? 5 },
                    opts,
                    "arith-partial-blank",
                  )}
                </span>
              </>
            ) : null}
          </>
        ) : null}

        {showResultRow && !(block.partialRows && block.partialRows.length > 0) ? (
          <>
            <span className="arith-cell arith-op-col" aria-hidden="true" />
            {Array.from({ length: cols }, (_, colIdx) => {
              const place = cols - 1 - colIdx;
              const slot = slotMap.get(`res:${place}`);
              if (slot) {
                return (
                  <span key={`r-${place}`} className="arith-cell">
                    {renderArithBlankCell(slot, false, opts)}
                  </span>
                );
              }
              if (resultDisplay === "symbols") {
                const symIdx = colIdx - (cols - resultChars.length);
                return (
                  <span key={`r-${place}`} className="arith-cell mm-arith-symbol">
                    {symIdx >= 0 ? (CIRCLED_NUMBERS[symIdx] ?? "○") : ""}
                  </span>
                );
              }
              if (resultDisplay === "custom") {
                return (
                  <span key={`r-${place}`} className="arith-cell">
                    {customPadded[colIdx]}
                  </span>
                );
              }
              return (
                <span key={`r-${place}`} className="arith-cell">
                  {resultPadded[colIdx]}
                </span>
              );
            })}
          </>
        ) : null}
      </div>
    </div>
  );
}

function renderNumberLine(block: Extract<AnswerPanelBlock, { type: "number_line" }>) {
  const min = Number.isFinite(block.min) ? block.min : 0;
  const max = Number.isFinite(block.max) && block.max > min ? block.max : min + 10;
  const rawStep = Number.isFinite(block.step) && block.step > 0 ? block.step : 1;
  const span = max - min;
  const tickCount = Math.min(40, Math.max(2, Math.floor(span / rawStep) + 1));
  const step = span / (tickCount - 1);
  const padX = 28;
  const width = 480;
  const innerW = width - padX * 2;
  const y = 34;
  const highlightSet = new Set(
    (block.highlights ?? []).map((n) => Math.round(n * 1000) / 1000),
  );

  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const val = Math.round((min + i * step) * 1000) / 1000;
    const x = padX + (i / (tickCount - 1)) * innerW;
    return { val, x };
  });

  return (
    <div className="mm-panel-block-svg-card">
      {block.label ? (
        <div className="mm-panel-block-box-title">
          <InlineMathText text={block.label} />
        </div>
      ) : null}
      <svg viewBox={`0 0 ${width} 72`} role="img" aria-label={block.label || `수직선 ${min}부터 ${max}`}>
        <line x1={padX - 10} y1={y} x2={width - padX + 10} y2={y} stroke="#334155" strokeWidth="2.2" />
        <polygon points={`${width - padX + 16},${y} ${width - padX + 7},${y - 5} ${width - padX + 7},${y + 5}`} fill="#334155" />
        {ticks.map(({ val, x }, i) => {
          const isHighlighted = highlightSet.has(val);
          const showLabel = tickCount <= 13 || i === 0 || i === tickCount - 1 || i % Math.ceil(tickCount / 10) === 0 || isHighlighted;
          return (
            <g key={i}>
              <line x1={x} y1={y - 7} x2={x} y2={y + 7} stroke="#334155" strokeWidth="1.8" />
              {isHighlighted ? (
                <circle cx={x} cy={y} r="5.5" fill="#16a34a" stroke="#ffffff" strokeWidth="1.8" />
              ) : null}
              {showLabel ? (
                <text
                  x={x}
                  y={y + 24}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight={isHighlighted ? "700" : "500"}
                  fill={isHighlighted ? "#15803d" : "#334155"}
                >
                  {val}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function renderFractionBar(block: Extract<AnswerPanelBlock, { type: "fraction_bar" }>) {
  const denom = Math.max(1, Math.min(24, Math.round(block.denominator || 4)));
  const numer = Math.max(0, Math.min(denom, Math.round(block.numerator || 0)));
  const width = 440;
  const height = 46;
  const cellW = (width - 8) / denom;
  const fill = block.color || "#86efac";

  return (
    <div className="mm-panel-block-svg-card">
      {block.label ? (
        <div className="mm-panel-block-box-title">
          <InlineMathText text={block.label} />
        </div>
      ) : null}
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={block.label || `분수 막대 ${numer}/${denom}`}>
        {Array.from({ length: denom }, (_, i) => (
          <rect
            key={i}
            x={4 + i * cellW}
            y={4}
            width={cellW}
            height={height - 8}
            fill={i < numer ? fill : "#ffffff"}
            stroke="#334155"
            strokeWidth="1.8"
          />
        ))}
      </svg>
    </div>
  );
}

function renderDiagramBlankInput(
  slot: { fieldIndex?: number; answer?: string; maxLength?: number; value?: string },
  opts: {
    interactive: boolean;
    values?: readonly unknown[];
    activeFieldIndex?: number | null;
    onFieldChange?: (fieldIndex: number, nextValue: string) => void;
    onFocusField?: (fieldIndex: number | null) => void;
  },
  extraClass = "",
) {
  if (typeof slot.fieldIndex !== "number" || !Number.isInteger(slot.fieldIndex) || slot.fieldIndex < 0) {
    return <span className={`mm-diagram-static-val ${extraClass}`.trim()}>{slot.value ?? ""}</span>;
  }
  const fieldIndex = slot.fieldIndex;
  const maxLen = slot.maxLength ?? 6;
  if (opts.onFieldChange) {
    const current = String(opts.values?.[fieldIndex] ?? "");
    const isActive = opts.interactive && opts.activeFieldIndex === fieldIndex;
    return (
      <input
        type="text"
        inputMode="none"
        className={`mm-diagram-blank ${extraClass}${isActive ? " is-active" : ""}${current ? " is-filled" : ""}`.trim()}
        data-testid={`assignment-answer-${fieldIndex}`}
        data-keypad-open={isActive}
        aria-label={`빈칸 ${fieldIndex + 1}`}
        disabled={!opts.interactive}
        value={current}
        maxLength={maxLen}
        onFocus={() => opts.onFocusField?.(fieldIndex)}
        onClick={() => opts.onFocusField?.(fieldIndex)}
        onKeyDown={(event) => {
          if (event.key === "Escape") opts.onFocusField?.(null);
        }}
        onChange={(event) => {
          const cleaned = event.target.value.replace(/[^0-9.-]/g, "").slice(0, maxLen);
          opts.onFieldChange?.(fieldIndex, cleaned);
        }}
      />
    );
  }
  return (
    <span
      className={`mm-diagram-blank-preview ${extraClass}`.trim()}
      title={slot.answer ? `정답: ${slot.answer}` : "빈칸"}
    >
      {slot.answer ?? ""}
    </span>
  );
}

function renderMathFlow(
  block: Extract<AnswerPanelBlock, { type: "math_flow" }>,
  opts: {
    interactive: boolean;
    values?: readonly unknown[];
    activeFieldIndex?: number | null;
    onFieldChange?: (fieldIndex: number, nextValue: string) => void;
    onFocusField?: (fieldIndex: number | null) => void;
  },
) {
  const renderNode = (node: MathFlowNodeSpec, key: string) => {
    const shape = node.shape ?? "pill";
    const isBlank = typeof node.fieldIndex === "number" && node.fieldIndex >= 0;
    return (
      <div
        key={key}
        className={`mm-flow-node is-${shape}${isBlank ? " is-blank" : ""}`}
      >
        {renderDiagramBlankInput(node, opts, "mm-flow-input")}
      </div>
    );
  };

  return (
    <div className="mm-panel-block-diagram-card">
      {block.title ? <div className="mm-diagram-title">{block.title}</div> : null}
      <div className="mm-flow-track" aria-label={block.title ?? "연산 흐름도"}>
        {renderNode(block.start, "start")}
        {(block.steps ?? []).map((step, idx) => (
          <React.Fragment key={`step-${idx}`}>
            <div className="mm-flow-connector">
              <span className="mm-flow-op">{step.operator}</span>
              <span className="mm-flow-arrow" aria-hidden="true">→</span>
            </div>
            {renderNode(step.target, `target-${idx}`)}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function renderNumberBond(
  block: Extract<AnswerPanelBlock, { type: "number_bond" }>,
  opts: {
    interactive: boolean;
    values?: readonly unknown[];
    activeFieldIndex?: number | null;
    onFieldChange?: (fieldIndex: number, nextValue: string) => void;
    onFocusField?: (fieldIndex: number | null) => void;
  },
) {
  const renderSlot = (slot: NumberBondSlotSpec, area: "left" | "right" | "bottom") => {
    const isBlank = typeof slot.fieldIndex === "number" && slot.fieldIndex >= 0;
    return (
      <div className={`mm-bond-cell is-${area}${isBlank ? " is-blank" : ""}`}>
        {renderDiagramBlankInput(slot, opts, "mm-bond-input")}
      </div>
    );
  };

  return (
    <div className="mm-panel-block-diagram-card">
      {block.title ? <div className="mm-diagram-title">{block.title}</div> : null}
      <div className="mm-bond-list" aria-label={block.title ?? "규칙 원형 도식"}>
        {(block.cards ?? []).map((card, idx) => (
          <div key={`bond-${idx}`} className={`mm-bond-card${card.isExample ? " is-example" : ""}`}>
            {card.label ? <div className="mm-bond-label">{card.label}</div> : null}
            <div className="mm-bond-circle">
              <div className="mm-bond-top">
                {renderSlot(card.left, "left")}
                {renderSlot(card.right, "right")}
              </div>
              {renderSlot(card.bottom, "bottom")}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export const AnswerPanelBlocks: React.FC<AnswerPanelBlocksProps> = ({
  blocks,
  interactive = true,
  values,
  activeFieldIndex = null,
  onFieldChange,
  onFocusField,
  onWidgetStateChange,
}) => {
  if (!blocks.length) return null;

  return (
    <div className="mm-panel-blocks" data-testid="answer-panel-blocks">
      {blocks.map((block) => {
        if (block.type === "math_box") {
          const tone = block.tone ?? "mint";
          const align = block.align ?? "center";
          return (
            <div
              key={block.id}
              className={`mm-panel-block-math-box is-tone-${tone}${align === "center" ? " is-center" : ""}`}
            >
              {block.title ? (
                <div className="mm-panel-block-box-title">
                  <InlineMathText text={block.title} />
                </div>
              ) : null}
              <InlineMathText text={block.text} />
            </div>
          );
        }

        if (block.type === "text") {
          return (
            <div
              key={block.id}
              className={`mm-panel-block-text${block.align === "center" ? " is-center" : ""}`}
            >
              <InlineMathText text={block.text} />
            </div>
          );
        }

        if (block.type === "table") {
          return (
            <div key={block.id} className="mm-panel-block-table-wrap">
              {block.caption ? (
                <div className="mm-panel-block-table-caption">
                  <InlineMathText text={block.caption} />
                </div>
              ) : null}
              <table className="mm-panel-block-table">
                {block.headers && block.headers.length > 0 ? (
                  <thead>
                    <tr>
                      {block.headers.map((header, i) => (
                        <th key={i}>
                          <InlineMathText text={header} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                ) : null}
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx}>
                          <InlineMathText text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "vertical_arithmetic") {
          return (
            <React.Fragment key={block.id}>
              {renderVerticalArithmetic(block, {
                interactive,
                values,
                activeFieldIndex,
                onFieldChange,
                onFocusField,
              })}
            </React.Fragment>
          );
        }

        if (block.type === "number_line") {
          return <React.Fragment key={block.id}>{renderNumberLine(block)}</React.Fragment>;
        }

        if (block.type === "fraction_bar") {
          return <React.Fragment key={block.id}>{renderFractionBar(block)}</React.Fragment>;
        }

        if (block.type === "math_flow") {
          return (
            <React.Fragment key={block.id}>
              {renderMathFlow(block, {
                interactive,
                values,
                activeFieldIndex,
                onFieldChange,
                onFocusField,
              })}
            </React.Fragment>
          );
        }

        if (block.type === "number_bond") {
          return (
            <React.Fragment key={block.id}>
              {renderNumberBond(block, {
                interactive,
                values,
                activeFieldIndex,
                onFieldChange,
                onFocusField,
              })}
            </React.Fragment>
          );
        }

        if (block.type === "widget") {
          const height = Math.max(180, Math.min(480, block.height ?? 280));
          return (
            <div
              key={block.id}
              className="mm-panel-block-widget"
              style={{ position: "relative", width: 480, maxWidth: "100%", height, margin: "0 auto" }}
            >
              <InteractiveWidgetHost
                element={{
                  id: block.id,
                  type: "interactive_widget",
                  attributes: { x: 0, y: 0, width: 480, height },
                  widget: block.widget,
                }}
                scale={1}
                interactive={interactive}
                onStateChange={onWidgetStateChange}
              />
            </div>
          );
        }

        return null;
      })}
    </div>
  );
};
