import { memo, useEffect, useState, type ReactNode } from "react";
import { Circle, Group, Image as KonvaImage, Line, Path, Rect, Text } from "react-konva";
import { hasInlineMath, ONS_MATH_TOKENS } from "@modu/student-renderer";
import { isAvatarUri, parseAvatarUri } from "./avatar/avatarParts";
import { renderVectorAvatarDataUri } from "./avatar/vectorRenderer";
import {
  isIllustrationUri,
  isPeepsUri,
  parsePeepsUri,
  renderOpenPeepsDataUri,
  resolveIllustrationStaticUrl,
} from "./avatar/openPeepsRenderer";
import { isIconUri, parseIconUri } from "./icons/mathIconCatalog";
import { renderMathIconDataUri } from "./icons/mathIconRenderer";
import type Konva from "konva";
import type { EditorShape } from "../types/editorShape";
import { connectorPathData } from "./connectorGeometry";
import { estimateWrappedTextHeight, layoutInlineMathLines, measureFractionLayout, normalizedTextBoxHeight, normalizedTextBoxWidth, parseFractionLatex, type FractionLatex } from "./converters";
import { KONVA_PREVIEW_FONT_FAMILY, normalizePreviewFontFamily } from "./fonts";
import { renderLatexToSvgDataUrl } from "./latexRenderer";
import { pathDataForShape } from "./shapeGeometry";
import { getTableCell, tableColumnEdges, tableRowEdges, tableTotalHeight, tableTotalWidth } from "./tableUtils";

interface ShapeRendererProps {
  shape: EditorShape;
  isSelected: boolean;
  activeTableCell?: { row: number; col: number } | null;
  interactive?: boolean;
  scale?: number;
  nodeRef: (node: Konva.Node | null) => void;
  onSelect: (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onDoubleClick?: (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onDragStart: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragMove: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onContextMenu: (event: Konva.KonvaEventObject<MouseEvent>) => void;
  onHoverEnter?: (shapeId: string) => void;
  onHoverLeave?: (shapeId: string) => void;
}

const DEFAULT_INK = ONS_MATH_TOKENS.light.ink;

const hatchCanvasCache = new Map<string, HTMLCanvasElement>();

function parseHatchFill(fill: string | undefined): string | null {
  if (!fill) return null;
  const trimmed = fill.trim();
  if (!trimmed.toLowerCase().startsWith("hatch:")) return null;
  return trimmed.slice(6).trim() || DEFAULT_INK;
}

function getHatchPatternCanvas(color: string): HTMLCanvasElement | undefined {
  if (typeof document === "undefined") return undefined;
  const key = color.trim().toLowerCase();
  const cached = hatchCanvasCache.get(key);
  if (cached) return cached;
  const size = 12;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-2, size + 2);
  ctx.lineTo(size + 2, -2);
  ctx.moveTo(-2, 2);
  ctx.lineTo(2, -2);
  ctx.moveTo(size - 2, size + 2);
  ctx.lineTo(size + 2, size - 2);
  ctx.stroke();
  hatchCanvasCache.set(key, canvas);
  return canvas;
}

function konvaFillProps(fill: string | undefined): {
  fill?: string;
  fillPatternImage?: HTMLImageElement;
  fillPatternRepeat?: "repeat";
} {
  const hatchColor = parseHatchFill(fill);
  if (hatchColor) {
    const patternCanvas = getHatchPatternCanvas(hatchColor);
    if (patternCanvas) {
      return {
        fill: undefined,
        fillPatternImage: patternCanvas as unknown as HTMLImageElement,
        fillPatternRepeat: "repeat",
      };
    }
  }
  return { fill: normalizeFill(fill) };
}

export const ShapeRenderer = memo(function ShapeRenderer({ shape, isSelected, activeTableCell, nodeRef, scale = 1, interactive = true, onSelect, onDoubleClick, onDragStart, onDragMove, onDragEnd, onContextMenu, onHoverEnter, onHoverLeave }: ShapeRendererProps) {
  const common = {
    id: shape.id,
    ref: nodeRef,
    x: shape.x,
    y: shape.y,
    rotation: shape.rotation ?? 0,
    offsetX: shape.offsetX ?? 0,
    offsetY: shape.offsetY ?? 0,
    opacity: shape.opacity ?? 1,
    visible: shape.visible ?? true,
    draggable: interactive && !shape.locked,
    listening: interactive,
    onClick: onSelect,
    onTap: onSelect,
    onDblClick: onDoubleClick,
    onDblTap: onDoubleClick,
    onDragStart,
    onDragMove,
    onDragEnd,
    onContextMenu,
    onMouseEnter: interactive && onHoverEnter ? () => onHoverEnter(shape.id) : undefined,
    onMouseLeave: interactive && onHoverLeave ? () => onHoverLeave(shape.id) : undefined,
  };

  switch (shape.type) {
    case "rect":
      return (
        <Rect
          {...common}
          width={shape.width}
          height={shape.height}
          {...konvaFillProps(shape.fill)}
          hitStrokeWidth={Math.max(10 / scale, shape.strokeWidth ?? 1)}
          stroke={shape.stroke ?? DEFAULT_INK}
          strokeWidth={shape.strokeWidth ?? 1}
          dash={dashArray(shape.strokeDasharray)}
          lineJoin="round"
          cornerRadius={shape.cornerRadius ?? 0}
        />
      );
    case "circle":
      return (
        <Circle
          {...common}
          radius={shape.radius}
          {...konvaFillProps(shape.fill)}
          hitStrokeWidth={Math.max(10 / scale, shape.strokeWidth ?? 1)}
          stroke={shape.stroke ?? DEFAULT_INK}
          strokeWidth={shape.strokeWidth ?? 1}
          dash={dashArray(shape.strokeDasharray)}
        />
      );
    case "line":
      return (
        <Line
          {...common}
          points={shape.points}
          stroke={shape.stroke ?? DEFAULT_INK}
          strokeWidth={shape.strokeWidth ?? 1.2}
          dash={dashArray(shape.strokeDasharray)}
          hitStrokeWidth={Math.max(14 / scale, shape.strokeWidth ?? 1.2)}
          lineCap="round"
          lineJoin="round"
        />
      );
    case "connector":
      return (
        <Path
          {...common}
          data={connectorPathData(shape)}
          fill="transparent"
          stroke={shape.stroke ?? DEFAULT_INK}
          strokeWidth={shape.strokeWidth ?? 1.2}
          dash={dashArray(shape.strokeDasharray)}
          hitStrokeWidth={Math.max(14 / scale, shape.strokeWidth ?? 1.2)}
          lineCap="round"
          lineJoin="round"
        />
      );
    case "path":
      return (
        <Path
          {...common}
          data={pathDataForShape(shape)}
          {...konvaFillProps(shape.fill)}
          hitStrokeWidth={Math.max(10 / scale, shape.strokeWidth ?? 1)}
          stroke={shape.stroke ?? DEFAULT_INK}
          strokeWidth={shape.strokeWidth ?? 1.2}
          dash={dashArray(shape.strokeDasharray)}
          lineCap="round"
          lineJoin="round"
        />
      );
    case "text": {
      const textWidth =
        shape.sourceKind === "text_box" && typeof shape.width === "number"
          ? normalizedTextBoxWidth(shape.text, shape.fontSize, shape.width, shape.align ?? "left")
          : shape.width;
      const textHeight =
        typeof textWidth === "number"
          ? normalizedTextBoxHeight(shape.text, shape.fontSize, textWidth, shape.height, shape.lineHeight ?? 1.25, shape.fontFamily, Boolean(shape.interaction))
          : undefined;
      if (hasInlineMath(shape.text)) {
        return (
          <InlineMathTextRenderer
            shape={shape}
            common={common}
            boxWidth={textWidth}
            boxHeight={textHeight}
          />
        );
      }
      return (
        <Text
          {...common}
          text={shape.text}
          fontSize={shape.fontSize}
          fontFamily={normalizePreviewFontFamily(shape.fontFamily)}
          fill={shape.fill ?? DEFAULT_INK}
          width={textWidth}
          height={textHeight}
          wrap={shape.sourceKind !== "text_box" && !shape.text.includes("\n") ? "none" : "word"}
          align={shape.align ?? "left"}
          verticalAlign={shape.valign ?? (shape.sourceKind === "text_box" || typeof textHeight === "number" ? "middle" : undefined)}
          lineHeight={shape.lineHeight ?? 1.25}
        />
      );
    }
    case "image":
      return <ImageShapeRenderer shape={shape} common={common} />;
    case "math":
      return <MathShapeRenderer shape={shape} common={common} />;
    case "baseTenBlock":
      return <BaseTenBlockRenderer shape={shape} common={common} />;
    case "table":
      return <TableShapeRenderer shape={shape} isSelected={isSelected} activeCell={activeTableCell} common={common} />;
    case "interactiveWidget":
      return <InteractiveWidgetPreviewRenderer shape={shape} isSelected={isSelected} common={common} />;
  }
});

function TableShapeRenderer({
  shape,
  isSelected,
  activeCell,
  common,
}: {
  shape: Extract<EditorShape, { type: "table" }>;
  isSelected: boolean;
  activeCell?: { row: number; col: number } | null;
  common: Record<string, unknown>;
}) {
  const totalW = tableTotalWidth(shape);
  const totalH = tableTotalHeight(shape);
  const colEdges = tableColumnEdges(shape.columnWidths);
  const rowEdges = tableRowEdges(shape.rowHeights);
  const stroke = shape.stroke ?? "#111827";
  const strokeWidth = shape.strokeWidth ?? 1.2;
  const rows = shape.rowHeights.length;
  const cols = shape.columnWidths.length;

  return (
    <Group {...common} width={totalW} height={totalH}>
      {/* Outer table background */}
      <Rect
        x={0}
        y={0}
        width={totalW}
        height={totalH}
        {...konvaFillProps(shape.fill ?? "#ffffff")}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
      {/* Per-cell background shading */}
      {shape.cells.map((cell) => {
        if (!cell.fill || cell.fill === "none" || cell.fill === "transparent") return null;
        const left = colEdges[cell.col - 1];
        const right = colEdges[cell.col];
        const top = rowEdges[cell.row - 1];
        const bottom = rowEdges[cell.row];
        if (left === undefined || right === undefined || top === undefined || bottom === undefined) return null;
        return (
          <Rect
            key={`bg-r${cell.row}c${cell.col}`}
            x={left}
            y={top}
            width={Math.max(1, right - left)}
            height={Math.max(1, bottom - top)}
            fill={cell.fill}
            listening={false}
          />
        );
      })}
      {/* Vertical internal grid lines */}
      {colEdges.slice(1, -1).map((edgeX, idx) => (
        <Line
          key={`v-${idx + 1}`}
          points={[edgeX, 0, edgeX, totalH]}
          stroke={stroke}
          strokeWidth={strokeWidth}
          listening={false}
        />
      ))}
      {/* Horizontal internal grid lines */}
      {rowEdges.slice(1, -1).map((edgeY, idx) => (
        <Line
          key={`h-${idx + 1}`}
          points={[0, edgeY, totalW, edgeY]}
          stroke={stroke}
          strokeWidth={strokeWidth}
          listening={false}
        />
      ))}
      {/* Outer crisp border overlay so cell fills never cover outer border */}
      <Rect
        x={0}
        y={0}
        width={totalW}
        height={totalH}
        fill="transparent"
        stroke={stroke}
        strokeWidth={strokeWidth}
        listening={false}
      />
      {/* Cell text contents */}
      {Array.from({ length: rows }, (_, rIdx) =>
        Array.from({ length: cols }, (_, cIdx) => {
          const row = rIdx + 1;
          const col = cIdx + 1;
          const cell = getTableCell(shape, row, col);
          if (!cell.text) return null;
          const left = colEdges[cIdx];
          const top = rowEdges[rIdx];
          const cellW = Math.max(8, colEdges[cIdx + 1] - left);
          const cellH = Math.max(8, rowEdges[rIdx + 1] - top);
          return (
            <Text
              key={`txt-r${row}c${col}`}
              x={left + 6}
              y={top + 2}
              width={Math.max(4, cellW - 12)}
              height={Math.max(4, cellH - 4)}
              text={cell.text}
              fontSize={cell.fontSize || 20}
              fontFamily={KONVA_PREVIEW_FONT_FAMILY}
              fill={cell.color || "#111827"}
              align={cell.align ?? "center"}
              verticalAlign="middle"
              lineHeight={1.25}
              wrap="word"
              listening={false}
            />
          );
        }),
      )}
      {/* PowerPoint-style active cell highlight */}
      {isSelected && activeCell && activeCell.row >= 1 && activeCell.row <= rows && activeCell.col >= 1 && activeCell.col <= cols ? (
        <Rect
          x={colEdges[activeCell.col - 1] + 1}
          y={rowEdges[activeCell.row - 1] + 1}
          width={Math.max(2, colEdges[activeCell.col] - colEdges[activeCell.col - 1] - 2)}
          height={Math.max(2, rowEdges[activeCell.row] - rowEdges[activeCell.row - 1] - 2)}
          fill="rgba(37, 99, 235, 0.07)"
          stroke="#2563eb"
          strokeWidth={2}
          listening={false}
        />
      ) : null}
    </Group>
  );
}

function InteractiveWidgetPreviewRenderer({
  shape,
  isSelected,
  common,
}: {
  shape: Extract<EditorShape, { type: "interactiveWidget" }>;
  isSelected: boolean;
  common: Record<string, unknown>;
}) {
  const w = Math.max(40, shape.width);
  const h = Math.max(40, shape.height);

  return (
    <Group {...common}>
      <Rect
        width={w}
        height={h}
        fill="rgba(2, 132, 199, 0.001)"
        stroke={isSelected ? "#0284c7" : "rgba(2, 132, 199, 0.35)"}
        strokeWidth={isSelected ? 1.75 : 1.25}
        dash={[6, 4]}
        cornerRadius={10}
      />
    </Group>
  );
}

function BaseTenBlockRenderer({
  shape,
  common,
}: {
  shape: Extract<EditorShape, { type: "baseTenBlock" }>;
  common: Record<string, unknown>;
}) {
  const stroke = shape.stroke ?? "#7ea86f";
  const strokeWidth = shape.strokeWidth ?? 0.8;
  const frontFill = normalizeFill(shape.fill ?? "#b9dd9f");
  const topFill = normalizeFill(shape.topFill ?? "#d2edbf");
  const sideFill = normalizeFill(shape.sideFill ?? "#9fcd86");
  const grid = baseTenGridSpec(shape.kind);
  const depth = normalizedBaseTenDepth(shape, grid);
  const frontY = depth;

  return (
    <Group {...common}>
      <Path
        data={`M 0 ${frontY} L ${depth} 0 L ${shape.width + depth} 0 L ${shape.width} ${frontY} Z`}
        fill={topFill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        lineJoin="round"
      />
      <Path
        data={`M ${shape.width} ${frontY} L ${shape.width + depth} 0 L ${shape.width + depth} ${shape.height} L ${shape.width} ${
          shape.height + frontY
        } Z`}
        fill={sideFill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        lineJoin="round"
      />
      <Rect x={0} y={frontY} width={shape.width} height={shape.height} fill={frontFill} stroke={stroke} strokeWidth={strokeWidth} />
      {grid.rows > 1 || grid.cols > 1 || grid.depthSegments > 1 ? (
        <BaseTenGridLines width={shape.width} height={shape.height} depth={depth} frontY={frontY} grid={grid} stroke={stroke} />
      ) : null}
    </Group>
  );
}

function baseTenGridSpec(kind: Extract<EditorShape, { type: "baseTenBlock" }>["kind"]): { rows: number; cols: number; depthSegments: number } {
  switch (kind) {
    case "thousand":
      return { rows: 10, cols: 10, depthSegments: 10 };
    case "hundred":
      return { rows: 10, cols: 10, depthSegments: 1 };
    case "ten":
      return { rows: 10, cols: 1, depthSegments: 1 };
    case "one":
      return { rows: 1, cols: 1, depthSegments: 1 };
  }
}

function normalizedBaseTenDepth(
  shape: Extract<EditorShape, { type: "baseTenBlock" }>,
  grid: { rows: number; cols: number; depthSegments: number },
): number {
  const cellWidth = shape.width / grid.cols;
  const cellHeight = shape.height / grid.rows;
  const unitDepth = Math.min(cellWidth, cellHeight) / Math.SQRT2;
  return Math.max(0, unitDepth * grid.depthSegments);
}
function BaseTenGridLines({
  width,
  height,
  depth,
  frontY,
  grid,
  stroke,
}: {
  width: number;
  height: number;
  depth: number;
  frontY: number;
  grid: { rows: number; cols: number; depthSegments: number };
  stroke: string;
}) {
  const lines = [];
  for (let i = 1; i < grid.cols; i += 1) {
    const x = (width / grid.cols) * i;
    lines.push(<Line key={`front-v-${i}`} points={[x, frontY, x, frontY + height]} stroke={stroke} strokeWidth={0.38} listening={false} />);
    if (depth > 0) {
      lines.push(<Line key={`top-col-${i}`} points={[x, frontY, x + depth, 0]} stroke={stroke} strokeWidth={0.32} listening={false} />);
    }
  }
  for (let i = 1; i < grid.rows; i += 1) {
    const y = frontY + (height / grid.rows) * i;
    lines.push(<Line key={`front-h-${i}`} points={[0, y, width, y]} stroke={stroke} strokeWidth={0.38} listening={false} />);
    if (depth > 0) {
      lines.push(<Line key={`side-row-${i}`} points={[width, y, width + depth, y - depth]} stroke={stroke} strokeWidth={0.32} listening={false} />);
    }
  }
  for (let i = 1; i < grid.depthSegments; i += 1) {
    const d = (depth / grid.depthSegments) * i;
    lines.push(<Line key={`top-depth-${i}`} points={[d, frontY - d, width + d, frontY - d]} stroke={stroke} strokeWidth={0.32} listening={false} />);
    lines.push(<Line key={`side-depth-${i}`} points={[width + d, frontY - d, width + d, frontY - d + height]} stroke={stroke} strokeWidth={0.32} listening={false} />);
  }
  return <>{lines}</>;
}

function ImageShapeRenderer({ shape, common }: { shape: Extract<EditorShape, { type: "image" }>; common: Record<string, unknown> }) {
  const image = useLoadedImage(shape.src);
  if (!image) {
    return (
      <Group {...common}>
        <Rect width={shape.width} height={shape.height} fill="#f8fafc" stroke="#94a3b8" dash={[6, 4]} />
        <Text width={shape.width} height={shape.height} text="Image" align="center" verticalAlign="middle" fill="#64748b" />
      </Group>
    );
  }
  const fit = fitImageInBox(image, shape.width, shape.height, shape.preserveAspectRatio);
  return (
    <Group {...common}>
      <KonvaImage image={image} x={fit.x} y={fit.y} width={fit.width} height={fit.height} />
    </Group>
  );
}

function MathShapeRenderer({ shape, common }: { shape: Extract<EditorShape, { type: "math" }>; common: Record<string, unknown> }) {
  const fontSize = shape.fontSize ?? 28;
  const textHeight = Math.max(shape.height, estimateWrappedTextHeight(shape.latex, fontSize, shape.width));
  const fraction = parseFractionLatex(shape.latex);
  const color = shape.color ?? "#111827";
  const image = useRenderedLatexImage(shape.latex, !fraction, color);

  if (fraction) {
    return <FractionShapeRenderer shape={shape} fraction={fraction} common={common} fontSize={fontSize} width={shape.width} height={shape.height} />;
  }

  if (image) {
    const fit = fitImageInBox(image, shape.width, shape.height, "xMinYMid meet");
    return (
      <Group {...common}>
        <Rect width={shape.width} height={shape.height} fill="#ffffff" />
        <KonvaImage image={image} x={fit.x} y={fit.y} width={fit.width} height={fit.height} />
      </Group>
    );
  }

  return (
    <Group {...common}>
      <Rect width={shape.width} height={Math.max(shape.height, textHeight)} fill="#ffffff" stroke="#94a3b8" dash={[5, 3]} cornerRadius={4} />
      <Text
        x={0}
        y={0}
        width={shape.width}
        height={textHeight}
        text={shape.latex || "ƒ(x)"}
        fontSize={fontSize}
        fontFamily={KONVA_PREVIEW_FONT_FAMILY}
        fill={color}
        verticalAlign="top"
      />
    </Group>
  );
}

function InlineMathTextRenderer({
  shape,
  common,
  boxWidth,
  boxHeight,
}: {
  shape: Extract<EditorShape, { type: "text" }>;
  common: Record<string, unknown>;
  boxWidth?: number;
  boxHeight?: number;
}) {
  const fontSize = shape.fontSize;
  const fontFamily = normalizePreviewFontFamily(shape.fontFamily);
  const fill = shape.fill ?? "#111827";
  const lineHeight = shape.lineHeight ?? 1.25;
  const align = shape.align ?? "left";
  const valign = shape.valign ?? (shape.sourceKind === "text_box" || typeof boxHeight === "number" ? "middle" : "top");
  const layout = layoutInlineMathLines(shape.text, fontSize, boxWidth, lineHeight, fontFamily);
  const totalW = boxWidth ?? layout.contentWidth;
  const totalH = boxHeight ?? layout.contentHeight;
  const startY =
    valign === "middle"
      ? (totalH - layout.contentHeight) / 2
      : valign === "bottom"
        ? totalH - layout.contentHeight
        : 0;

  let cursorY = startY;
  const children: ReactNode[] = [];

  layout.lines.forEach((line, lineIdx) => {
    const lineStartX =
      align === "center"
        ? (totalW - line.width) / 2
        : align === "right"
          ? totalW - line.width
          : 0;
    const lineCenterY = cursorY + line.height / 2;

    line.runs.forEach((run, runIdx) => {
      const rx = lineStartX + run.x;
      const key = `${lineIdx}-${runIdx}`;
      if (run.token.type === "text") {
        if (!run.token.value) return;
        children.push(
          <Text
            key={key}
            x={rx}
            y={lineCenterY - fontSize * 0.48}
            text={run.token.value}
            fontSize={fontSize}
            fontFamily={fontFamily}
            fill={fill}
            wrap="none"
          />,
        );
      } else if (run.token.type === "superscript") {
        const supFont = Math.max(10, Math.round(fontSize * 0.65));
        children.push(
          <Text
            key={key}
            x={rx}
            y={lineCenterY - fontSize * 0.68}
            text={run.token.value}
            fontSize={supFont}
            fontFamily={fontFamily}
            fill={fill}
            wrap="none"
          />,
        );
      } else if (run.token.type === "fraction" && run.fractionLayout) {
        const fl = run.fractionLayout;
        const padX = Math.max(3, Math.round(fontSize * 0.14));
        const fracStartX = rx + padX;
        const fractionX = fracStartX + fl.wholeWidth;
        const lineY = lineCenterY;
        const numY = lineY - fl.partFont * 1.04;
        const denY = lineY + Math.max(2, Math.round(fl.partFont * 0.08));
        const wholeY = lineY - fl.partFont * 0.48;
        if (run.token.whole) {
          children.push(
            <Text
              key={`${key}-whole`}
              x={fracStartX}
              y={wholeY}
              width={fl.wholeTextWidth}
              text={run.token.whole}
              fontSize={fl.partFont}
              fontFamily={fontFamily}
              fill={fill}
              align="center"
              wrap="none"
            />,
          );
        }
        children.push(
          <Text
            key={`${key}-num`}
            x={fractionX}
            y={numY}
            width={fl.fractionWidth}
            text={run.token.numerator}
            fontSize={fl.partFont}
            fontFamily={fontFamily}
            fill={fill}
            align="center"
            wrap="none"
          />,
          <Line
            key={`${key}-bar`}
            points={[fractionX, lineY, fractionX + fl.fractionWidth, lineY]}
            stroke={fill}
            strokeWidth={Math.max(1.6, Math.round(fontSize * 0.075 * 10) / 10)}
          />,
          <Text
            key={`${key}-den`}
            x={fractionX}
            y={denY}
            width={fl.fractionWidth}
            text={run.token.denominator}
            fontSize={fl.partFont}
            fontFamily={fontFamily}
            fill={fill}
            align="center"
            wrap="none"
          />,
        );
      }
    });

    cursorY += line.height;
  });

  return (
    <Group {...common}>
      <Rect width={Math.max(12, totalW)} height={Math.max(12, totalH)} fill="rgba(0,0,0,0.001)" />
      {children}
    </Group>
  );
}

function FractionShapeRenderer({
  shape,
  fraction,
  common,
  fontSize,
  width,
  height,
}: {
  shape: Extract<EditorShape, { type: "math" }>;
  fraction: FractionLatex;
  common: Record<string, unknown>;
  fontSize: number;
  width: number;
  height: number;
}) {
  const color = shape.color ?? "#111827";
  const {
    partFont,
    wholeTextWidth,
    wholeWidth,
    fractionWidth,
    contentWidth,
    contentHeight,
  } = measureFractionLayout(fraction, fontSize, KONVA_PREVIEW_FONT_FAMILY);
  const startX = (width - contentWidth) / 2;
  const effectiveHeight = Math.min(height, Math.max(50, fontSize * 2.5));
  const startY = (effectiveHeight - contentHeight) / 2;
  const fractionX = startX + wholeWidth;
  const lineY = startY + partFont * 1.04;
  const denY = lineY + Math.max(2, Math.round(partFont * 0.08));
  const wholeY = lineY - partFont * 0.48;

  return (
    <Group {...common}>
      {shape.fill && shape.fill !== "none" ? <Rect width={width} height={height} fill={normalizeFill(shape.fill)} /> : null}
      {fraction.whole ? (
        <Text
          x={startX}
          y={wholeY}
          width={wholeTextWidth}
          text={fraction.whole}
          fontSize={partFont}
          fontFamily={KONVA_PREVIEW_FONT_FAMILY}
          fill={color}
          align="center"
          wrap="none"
        />
      ) : null}
      <Text
        x={fractionX}
        y={startY}
        width={fractionWidth}
        text={fraction.numerator}
        fontSize={partFont}
        fontFamily={KONVA_PREVIEW_FONT_FAMILY}
        fill={color}
        align="center"
        wrap="none"
      />
      <Line points={[fractionX, lineY, fractionX + fractionWidth, lineY]} stroke={color} strokeWidth={2.2} />
      <Text
        x={fractionX}
        y={denY}
        width={fractionWidth}
        text={fraction.denominator}
        fontSize={partFont}
        fontFamily={KONVA_PREVIEW_FONT_FAMILY}
        fill={color}
        align="center"
        wrap="none"
      />
    </Group>
  );
}

function estimatePlainTextWidth(text: string, fontSize: number): number {
  return Math.max(fontSize, text.length * fontSize * 0.62);
}

const MAX_LATEX_IMAGE_CACHE = 500;
const latexImageCache = new Map<string, HTMLImageElement>();
const MAX_LOADED_IMAGE_CACHE = 200;
const loadedImageCache = new Map<string, HTMLImageElement>();

function readLruImage(cache: Map<string, HTMLImageElement>, key: string): HTMLImageElement | null {
  const cached = cache.get(key);
  if (!cached) return null;
  cache.delete(key);
  cache.set(key, cached);
  return cached;
}

function writeLruImage(cache: Map<string, HTMLImageElement>, key: string, img: HTMLImageElement, maxSize: number): void {
  cache.delete(key);
  cache.set(key, img);
  while (cache.size > maxSize) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function useRenderedLatexImage(latex: string, enabled: boolean, color = "#111827"): HTMLImageElement | null {
  const normalized = latex.trim();
  const cacheKey = enabled && normalized ? `${color}\0${normalized}` : "";
  const [image, setImage] = useState<HTMLImageElement | null>(() =>
    cacheKey ? readLruImage(latexImageCache, cacheKey) : null,
  );

  useEffect(() => {
    let cancelled = false;
    if (!enabled || !normalized) {
      setImage(null);
      return () => {
        cancelled = true;
      };
    }
    const cached = readLruImage(latexImageCache, cacheKey);
    if (cached) {
      setImage(cached);
      return () => {
        cancelled = true;
      };
    }
    setImage(null);
    renderLatexToSvgDataUrl(latex, color).then((dataUrl) => {
      if (cancelled || !dataUrl) return;
      const nextImage = new window.Image();
      nextImage.onload = () => {
        writeLruImage(latexImageCache, cacheKey, nextImage, MAX_LATEX_IMAGE_CACHE);
        if (!cancelled) setImage(nextImage);
      };
      nextImage.onerror = () => {
        if (!cancelled) setImage(null);
      };
      nextImage.src = dataUrl;
    });
    return () => {
      cancelled = true;
    };
  }, [cacheKey, color, enabled, latex, normalized]);

  return image;
}

function useLoadedImage(src: string): HTMLImageElement | null {
  const [image, setImage] = useState<HTMLImageElement | null>(() =>
    src ? readLruImage(loadedImageCache, src) : null,
  );

  useEffect(() => {
    if (!src) {
      setImage(null);
      return;
    }
    const cached = readLruImage(loadedImageCache, src);
    if (cached) {
      setImage(cached);
      return;
    }
    const resolvedSrc = isPeepsUri(src)
      ? renderOpenPeepsDataUri(parsePeepsUri(src))
      : isIllustrationUri(src)
        ? resolveIllustrationStaticUrl(src)
        : isAvatarUri(src)
          ? renderVectorAvatarDataUri(parseAvatarUri(src))
          : isIconUri(src)
            ? renderMathIconDataUri(parseIconUri(src))
            : src;
    const nextImage = new window.Image();
    nextImage.crossOrigin = "anonymous";
    nextImage.onload = () => {
      writeLruImage(loadedImageCache, src, nextImage, MAX_LOADED_IMAGE_CACHE);
      setImage(nextImage);
    };
    nextImage.onerror = () => setImage(null);
    nextImage.src = resolvedSrc;
    return () => {
      nextImage.onload = null;
      nextImage.onerror = null;
    };
  }, [src]);

  return image;
}

function dashArray(value: string | undefined): number[] | undefined {
  if (!value) return undefined;
  const dash = value
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part) && part > 0);
  return dash.length ? dash : undefined;
}

function normalizeFill(fill: string | undefined): string {
  if (!fill || fill === "none") return "transparent";
  return fill;
}

function fitImageInBox(image: HTMLImageElement, boxWidth: number, boxHeight: number, preserveAspectRatio = "xMidYMid meet") {
  const intrinsicWidth = image.naturalWidth || image.width || boxWidth;
  const intrinsicHeight = image.naturalHeight || image.height || boxHeight;
  if (!intrinsicWidth || !intrinsicHeight || preserveAspectRatio.includes("none")) {
    return { x: 0, y: 0, width: boxWidth, height: boxHeight };
  }

  const scale = preserveAspectRatio.includes("slice")
    ? Math.max(boxWidth / intrinsicWidth, boxHeight / intrinsicHeight)
    : Math.min(boxWidth / intrinsicWidth, boxHeight / intrinsicHeight);
  const width = intrinsicWidth * scale;
  const height = intrinsicHeight * scale;
  const x = alignOffset(boxWidth, width, preserveAspectRatio, "xMin", "xMax");
  const y = alignOffset(boxHeight, height, preserveAspectRatio, "YMin", "YMax");
  return { x, y, width, height };
}

function alignOffset(boxSize: number, contentSize: number, preserveAspectRatio: string, minToken: string, maxToken: string): number {
  if (preserveAspectRatio.includes(minToken)) return 0;
  if (preserveAspectRatio.includes(maxToken)) return boxSize - contentSize;
  return (boxSize - contentSize) / 2;
}
