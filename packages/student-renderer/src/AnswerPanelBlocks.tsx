import React from "react";
import "./AnswerPanelBlocks.css";
import { InlineMathText } from "./inlineMath";
import type { AnswerPanelBlock } from "./types";
import { InteractiveWidgetHost } from "./widgets/InteractiveWidgetHost";
import type { WidgetInteractionState } from "./widgets/types";

export interface AnswerPanelBlocksProps {
  blocks: AnswerPanelBlock[];
  interactive?: boolean;
  onWidgetStateChange?: (elementId: string, state: WidgetInteractionState) => void;
}

function renderVerticalArithmetic(
  block: Extract<AnswerPanelBlock, { type: "vertical_arithmetic" }>,
) {
  const topChars = Array.from(block.top.trim());
  const bottomChars = Array.from(block.bottom.trim());
  const resultChars = block.showResult && block.result ? Array.from(block.result.trim()) : [];
  const cols = Math.max(topChars.length, bottomChars.length, resultChars.length, 2);

  const padLeft = (chars: string[]) => [
    ...Array.from({ length: cols - chars.length }, () => ""),
    ...chars,
  ];

  const topPadded = padLeft(topChars);
  const bottomPadded = padLeft(bottomChars);
  const resultPadded = resultChars.length ? padLeft(resultChars) : null;

  return (
    <div className="mm-panel-block-vertical-arith-wrap">
      <div
        className="mm-panel-block-vertical-arith"
        style={{ "--arith-cols": cols } as React.CSSProperties}
        aria-label={`${block.top} ${block.operator} ${block.bottom}`}
      >
        <span aria-hidden="true" />
        {topPadded.map((ch, i) => (
          <span key={`t-${i}`}>{ch}</span>
        ))}
        <span className="arith-op">{block.operator}</span>
        {bottomPadded.map((ch, i) => (
          <span key={`b-${i}`}>{ch}</span>
        ))}
        <span className="arith-rule" aria-hidden="true" />
        {resultPadded ? (
          <>
            <span aria-hidden="true" />
            {resultPadded.map((ch, i) => (
              <span key={`r-${i}`}>{ch}</span>
            ))}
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

export const AnswerPanelBlocks: React.FC<AnswerPanelBlocksProps> = ({
  blocks,
  interactive = true,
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
          return <React.Fragment key={block.id}>{renderVerticalArithmetic(block)}</React.Fragment>;
        }

        if (block.type === "number_line") {
          return <React.Fragment key={block.id}>{renderNumberLine(block)}</React.Fragment>;
        }

        if (block.type === "fraction_bar") {
          return <React.Fragment key={block.id}>{renderFractionBar(block)}</React.Fragment>;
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
