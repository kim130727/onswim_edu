/* Lucian UX/UI Prompt #217 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#217 */
/* Adapted for responsive mobile math tables in modu-math student-renderer */
import React, { useState } from "react";
import type { CanvasChoiceSpec, InputSlot, RendererElement } from "./types";

export interface FooterToken {
  text: string;
  choiceValue?: string;
  choiceLabel?: string;
  selected?: boolean;
}

export interface ResponsiveTableModel {
  title: string[];
  rows: string[][];
  colCount: number;
  accentColor: string | null;
  footerLines: FooterToken[][];
  unmatchedChoices: Array<{ value: string; label: string; selected: boolean }>;
}

function readNum(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function dedupeSorted(values: number[], tolerance = 4): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const result: number[] = [];
  for (const val of sorted) {
    if (result.length === 0 || val - result[result.length - 1] > tolerance) {
      result.push(val);
    }
  }
  return result;
}

function isColoredStroke(stroke: string): boolean {
  const s = stroke.trim().toLowerCase();
  if (!s || s === "none") return false;
  return !["#000", "#000000", "#111", "#111111", "#111827", "#1e293b", "#202124", "#333", "#333333", "#334155", "black"].includes(s);
}

/**
 * Detects pure, clean grid tables in SVG RendererElements so mobile viewports
 * can render them as a responsive HTML table with dynamic cell wrapping and
 * preserved legible font size (>= 15.5px) instead of shrinking or scrolling.
 */
export function extractResponsiveTable(
  visibleElements: RendererElement[],
  slots: InputSlot[],
  canvasChoices: CanvasChoiceSpec[],
  selectedChoices: Set<string>,
): ResponsiveTableModel | null {
  if (slots.length > 0 || visibleElements.length < 4) return null;

  const rects: RendererElement[] = [];
  const lines: RendererElement[] = [];
  const texts: RendererElement[] = [];

  for (const el of visibleElements) {
    if (el.type === "rect") {
      rects.push(el);
    } else if (el.type === "line") {
      lines.push(el);
    } else if (el.type === "text" || el.type === "text_box") {
      if (String(el.text ?? "").trim()) texts.push(el);
    } else {
      // Images, paths, circles, polygons, widgets need fixed SVG coordinate layout.
      return null;
    }
  }

  if (rects.length !== 1) return null;
  const outer = rects[0];
  const oa = outer.attributes ?? {};
  const rx = readNum(oa.x);
  const ry = readNum(oa.y);
  const rw = readNum(oa.width);
  const rh = readNum(oa.height);
  if (rx === null || ry === null || rw === null || rh === null || rw < 160 || rh < 44) {
    return null;
  }

  const vXs: number[] = [];
  const hYs: number[] = [];
  const pad = 6;

  for (const line of lines) {
    const la = line.attributes ?? {};
    const x1 = readNum(la.x1);
    const y1 = readNum(la.y1);
    const x2 = readNum(la.x2);
    const y2 = readNum(la.y2);
    if (x1 === null || y1 === null || x2 === null || y2 === null) return null;

    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);

    const insideOuter =
      minX >= rx - pad && maxX <= rx + rw + pad && minY >= ry - pad && maxY <= ry + rh + pad;
    if (!insideOuter) return null;

    if (Math.abs(x1 - x2) <= 2 && maxY - minY >= rh * 0.65) {
      if (x1 > rx + 6 && x1 < rx + rw - 6) vXs.push((x1 + x2) / 2);
    } else if (Math.abs(y1 - y2) <= 2 && maxX - minX >= rw * 0.65) {
      if (y1 > ry + 6 && y1 < ry + rh - 6) hYs.push((y1 + y2) / 2);
    } else {
      return null;
    }
  }

  const colEdges = dedupeSorted([rx, ...vXs, rx + rw]);
  const rowEdges = dedupeSorted([ry, ...hYs, ry + rh]);
  const colCount = colEdges.length - 1;
  const rowCount = rowEdges.length - 1;
  if (colCount < 2 || rowCount < 2) return null;

  const grid: Array<Array<Array<{ y: number; text: string }>>> = Array.from({ length: rowCount }, () =>
    Array.from({ length: colCount }, () => []),
  );
  const titleItems: Array<{ y: number; x: number; text: string }> = [];
  const footerItems: Array<{ y: number; x: number; text: string; el: RendererElement }> = [];

  for (const el of texts) {
    const a = el.attributes ?? {};
    const x = readNum(a.x) ?? 0;
    const y = readNum(a.y) ?? 0;
    const fontSize = readNum(a["font-size"]) ?? 18;
    const w = readNum(a.width) ?? 0;
    const h = readNum(a.height) ?? 0;
    const cx = el.type === "text_box" && w > 0 ? x + w / 2 : x;
    const cy = el.type === "text_box" && h > 0 ? y + h / 2 : y - fontSize * 0.35;
    const text = String(el.text ?? "").trim();

    if (cy >= ry - 4 && cy <= ry + rh + 4 && cx >= rx - 4 && cx <= rx + rw + 4) {
      let c = colCount - 1;
      for (let i = 0; i < colCount; i += 1) {
        if (cx < colEdges[i + 1]) {
          c = i;
          break;
        }
      }
      let r = rowCount - 1;
      for (let i = 0; i < rowCount; i += 1) {
        if (cy < rowEdges[i + 1]) {
          r = i;
          break;
        }
      }
      grid[r][c].push({ y: cy, text });
    } else if (cy < ry - 4) {
      titleItems.push({ y: cy, x: cx, text });
    } else {
      footerItems.push({ y: cy, x: cx, text, el });
    }
  }

  const rows = grid.map((row) =>
    row.map((cell) =>
      cell
        .sort((a, b) => a.y - b.y)
        .map((item) => item.text)
        .join(" "),
    ),
  );

  // Ensure table actually has populated cells
  const nonEmptyCells = rows.flat().filter(Boolean).length;
  if (nonEmptyCells < 3) return null;

  titleItems.sort((a, b) => a.y - b.y || a.x - b.x);
  const title = titleItems.map((t) => t.text);

  // Match footer items with canvasChoices if present
  const choiceById = new Map<string, CanvasChoiceSpec>();
  const choiceByLabel = new Map<string, CanvasChoiceSpec>();
  for (const ch of canvasChoices) {
    for (const tid of ch.element_ids ?? []) {
      choiceById.set(tid, ch);
      choiceById.set(`${tid}.text`, ch);
    }
    if (ch.label) choiceByLabel.set(ch.label.trim(), ch);
    if (ch.value) choiceByLabel.set(ch.value.trim(), ch);
  }
  const matchedChoiceValues = new Set<string>();

  footerItems.sort((a, b) => a.y - b.y || a.x - b.x);
  const footerLines: FooterToken[][] = [];
  let currentLineY: number | null = null;
  for (const item of footerItems) {
    if (currentLineY === null || Math.abs(item.y - currentLineY) > 16) {
      footerLines.push([]);
      currentLineY = item.y;
    }
    const sourceRef = item.el.source_ref ?? "";
    const id = item.el.id ?? "";
    const isChoiceRole =
      String(item.el.attributes?.["data-semantic-role"] ?? "") === "choice" ||
      choiceById.has(sourceRef) ||
      choiceById.has(id);
    const matched =
      choiceById.get(sourceRef) ??
      choiceById.get(id) ??
      (isChoiceRole ? choiceByLabel.get(item.text) : undefined);

    const matchedValue = matched ? (matched.value ?? matched.choice_id ?? matched.label ?? "") : "";
    if (matched && matchedValue) {
      matchedChoiceValues.add(matchedValue);
      footerLines[footerLines.length - 1].push({
        text: item.text,
        choiceValue: matchedValue,
        choiceLabel: matched.label || item.text,
        selected: selectedChoices.has(matchedValue),
      });
    } else {
      footerLines[footerLines.length - 1].push({ text: item.text });
    }
  }

  const unmatchedChoices = canvasChoices
    .map((ch) => {
      const val = ch.value ?? ch.choice_id ?? ch.label ?? "";
      return {
        value: val,
        label: ch.label || val,
        selected: selectedChoices.has(val),
      };
    })
    .filter((ch) => Boolean(ch.value) && !matchedChoiceValues.has(ch.value));

  const rawStroke = String(oa.stroke ?? "");
  const accentColor = isColoredStroke(rawStroke) ? rawStroke : null;

  return {
    title,
    rows,
    colCount,
    accentColor,
    footerLines,
    unmatchedChoices,
  };
}

interface ResponsiveTableCardProps {
  model: ResponsiveTableModel;
  inputsEnabled: boolean;
  onChoiceTap?: (choiceValue: string) => void;
}

export const ResponsiveTableCard: React.FC<ResponsiveTableCardProps> = ({
  model,
  inputsEnabled,
  onChoiceTap,
}) => {
  const [activeCol, setActiveCol] = useState<number | null>(null);
  const dense = model.colCount >= 5;
  const style = model.accentColor
    ? ({ "--mm-table-accent": model.accentColor } as React.CSSProperties)
    : undefined;

  return (
    <div
      className={`modu-responsive-table-card${dense ? " is-dense" : ""}`}
      style={style}
      data-col={activeCol !== null ? String(activeCol) : ""}
      onPointerLeave={() => setActiveCol(null)}
    >
      {model.title.length > 0 && (
        <div className="modu-rtable-title">{model.title.join(" ")}</div>
      )}

      <div className="modu-rtable-wrap">
        <table className="modu-rtable">
          <thead>
            <tr>
              {model.rows[0].map((cell, colIdx) => (
                <th
                  key={`h-${colIdx}`}
                  scope="col"
                  className={`modu-rtable-cell${colIdx === 0 ? " is-lead" : ""}${activeCol === colIdx ? " is-col-hi" : ""}`}
                  onPointerEnter={() => setActiveCol(colIdx > 0 ? colIdx : null)}
                  onClick={() => setActiveCol((prev) => (colIdx > 0 ? (prev === colIdx ? null : colIdx) : null))}
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {model.rows.slice(1).map((row, rowIdx) => (
              <tr key={`r-${rowIdx}`}>
                {row.map((cell, colIdx) =>
                  colIdx === 0 ? (
                    <th
                      key={`c-${rowIdx}-${colIdx}`}
                      scope="row"
                      className="modu-rtable-cell is-lead"
                    >
                      {cell}
                    </th>
                  ) : (
                    <td
                      key={`c-${rowIdx}-${colIdx}`}
                      className={`modu-rtable-cell${activeCol === colIdx ? " is-col-hi" : ""}`}
                      onPointerEnter={() => setActiveCol(colIdx)}
                      onClick={() => setActiveCol((prev) => (prev === colIdx ? null : colIdx))}
                    >
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {model.footerLines.length > 0 && (
        <div className="modu-rtable-footer">
          {model.footerLines.map((line, lIdx) => (
            <div key={`fl-${lIdx}`} className="modu-rtable-footer-line">
              {line.map((tok, tIdx) =>
                tok.choiceValue && onChoiceTap ? (
                  <button
                    key={`tok-${tIdx}`}
                    type="button"
                    className={`modu-rtable-choice-pill${tok.selected ? " is-selected" : ""}`}
                    data-testid={`canvas-choice-${tok.choiceValue}`}
                    aria-pressed={tok.selected}
                    aria-label={tok.choiceLabel}
                    disabled={!inputsEnabled}
                    onClick={() => inputsEnabled && onChoiceTap(tok.choiceValue!)}
                  >
                    <span>{tok.text}</span>
                  </button>
                ) : (
                  <span key={`tok-${tIdx}`} className="modu-rtable-footer-text">
                    {tok.text}
                  </span>
                ),
              )}
            </div>
          ))}
        </div>
      )}

      {model.unmatchedChoices.length > 0 && onChoiceTap && (
        <div className="modu-rtable-choice-row">
          {model.unmatchedChoices.map((ch) => (
            <button
              key={`uc-${ch.value}`}
              type="button"
              className={`modu-rtable-choice-pill${ch.selected ? " is-selected" : ""}`}
              data-testid={`canvas-choice-${ch.value}`}
              aria-pressed={ch.selected}
              aria-label={ch.label}
              disabled={!inputsEnabled}
              onClick={() => inputsEnabled && onChoiceTap(ch.value)}
            >
              <span>{ch.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
