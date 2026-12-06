import type { TableCellData, TableShape } from "../types/editorShape";

export const MIN_TABLE_COL_WIDTH = 28;
export const MIN_TABLE_ROW_HEIGHT = 24;

export function roundTableNumber(value: number): number {
  return Math.round(value * 100) / 100;
}

export function tableTotalWidth(shape: Pick<TableShape, "columnWidths">): number {
  return shape.columnWidths.reduce((sum, width) => sum + Math.max(MIN_TABLE_COL_WIDTH, width), 0);
}

export function tableTotalHeight(shape: Pick<TableShape, "rowHeights">): number {
  return shape.rowHeights.reduce((sum, height) => sum + Math.max(MIN_TABLE_ROW_HEIGHT, height), 0);
}

export function tableColumnEdges(columnWidths: number[]): number[] {
  const edges = [0];
  for (const width of columnWidths) {
    edges.push(edges[edges.length - 1] + Math.max(MIN_TABLE_COL_WIDTH, width));
  }
  return edges;
}

export function tableRowEdges(rowHeights: number[]): number[] {
  const edges = [0];
  for (const height of rowHeights) {
    edges.push(edges[edges.length - 1] + Math.max(MIN_TABLE_ROW_HEIGHT, height));
  }
  return edges;
}

export function getTableCell(shape: TableShape, row: number, col: number): TableCellData {
  const existing = shape.cells.find((cell) => cell.row === row && cell.col === col);
  if (existing) return existing;
  return {
    row,
    col,
    text: "",
    fontSize: 20,
    color: "#111827",
    align: "center",
  };
}

export function upsertTableCell(
  shape: TableShape,
  row: number,
  col: number,
  patch: Partial<Omit<TableCellData, "row" | "col">>,
): TableShape {
  const current = getTableCell(shape, row, col);
  const nextCell: TableCellData = { ...current, ...patch, row, col };
  const exists = shape.cells.some((cell) => cell.row === row && cell.col === col);
  const cells = exists
    ? shape.cells.map((cell) => (cell.row === row && cell.col === col ? nextCell : cell))
    : [...shape.cells, nextCell];
  return { ...shape, cells };
}

export function hitTestTableCell(
  shape: TableShape,
  localX: number,
  localY: number,
): { row: number; col: number } | null {
  const colEdges = tableColumnEdges(shape.columnWidths);
  const rowEdges = tableRowEdges(shape.rowHeights);
  const totalW = colEdges[colEdges.length - 1] ?? 0;
  const totalH = rowEdges[rowEdges.length - 1] ?? 0;
  if (localX < 0 || localY < 0 || localX > totalW || localY > totalH) return null;

  let col = shape.columnWidths.length;
  for (let i = 0; i < shape.columnWidths.length; i += 1) {
    if (localX <= colEdges[i + 1]) {
      col = i + 1;
      break;
    }
  }
  let row = shape.rowHeights.length;
  for (let i = 0; i < shape.rowHeights.length; i += 1) {
    if (localY <= rowEdges[i + 1]) {
      row = i + 1;
      break;
    }
  }
  return { row, col };
}

export function resizeTableProportionally(
  shape: TableShape,
  nextWidth: number,
  nextHeight: number,
): TableShape {
  const currentWidth = Math.max(1, tableTotalWidth(shape));
  const currentHeight = Math.max(1, tableTotalHeight(shape));
  const minW = shape.columnWidths.length * MIN_TABLE_COL_WIDTH;
  const minH = shape.rowHeights.length * MIN_TABLE_ROW_HEIGHT;
  const targetWidth = Math.max(minW, nextWidth);
  const targetHeight = Math.max(minH, nextHeight);
  const scaleX = targetWidth / currentWidth;
  const scaleY = targetHeight / currentHeight;

  return {
    ...shape,
    columnWidths: shape.columnWidths.map((w) => roundTableNumber(Math.max(MIN_TABLE_COL_WIDTH, w * scaleX))),
    rowHeights: shape.rowHeights.map((h) => roundTableNumber(Math.max(MIN_TABLE_ROW_HEIGHT, h * scaleY))),
  };
}

export function resizeTableColumnDivider(
  shape: TableShape,
  dividerIndex: number, // 1 .. cols - 1
  nextLocalX: number,
): TableShape {
  if (dividerIndex < 1 || dividerIndex >= shape.columnWidths.length) return shape;
  const edges = tableColumnEdges(shape.columnWidths);
  const prevEdge = edges[dividerIndex - 1];
  const nextEdge = edges[dividerIndex + 1];
  const clampedX = Math.max(prevEdge + MIN_TABLE_COL_WIDTH, Math.min(nextEdge - MIN_TABLE_COL_WIDTH, nextLocalX));
  const nextColumnWidths = shape.columnWidths.slice();
  nextColumnWidths[dividerIndex - 1] = roundTableNumber(clampedX - prevEdge);
  nextColumnWidths[dividerIndex] = roundTableNumber(nextEdge - clampedX);
  return { ...shape, columnWidths: nextColumnWidths };
}

export function resizeTableRowDivider(
  shape: TableShape,
  dividerIndex: number, // 1 .. rows - 1
  nextLocalY: number,
): TableShape {
  if (dividerIndex < 1 || dividerIndex >= shape.rowHeights.length) return shape;
  const edges = tableRowEdges(shape.rowHeights);
  const prevEdge = edges[dividerIndex - 1];
  const nextEdge = edges[dividerIndex + 1];
  const clampedY = Math.max(prevEdge + MIN_TABLE_ROW_HEIGHT, Math.min(nextEdge - MIN_TABLE_ROW_HEIGHT, nextLocalY));
  const nextRowHeights = shape.rowHeights.slice();
  nextRowHeights[dividerIndex - 1] = roundTableNumber(clampedY - prevEdge);
  nextRowHeights[dividerIndex] = roundTableNumber(nextEdge - clampedY);
  return { ...shape, rowHeights: nextRowHeights };
}

export function distributeTableColumnsEvenly(shape: TableShape): TableShape {
  const count = Math.max(1, shape.columnWidths.length);
  const each = roundTableNumber(Math.max(MIN_TABLE_COL_WIDTH, tableTotalWidth(shape) / count));
  return {
    ...shape,
    columnWidths: Array.from({ length: count }, () => each),
  };
}

export function distributeTableRowsEvenly(shape: TableShape): TableShape {
  const count = Math.max(1, shape.rowHeights.length);
  const each = roundTableNumber(Math.max(MIN_TABLE_ROW_HEIGHT, tableTotalHeight(shape) / count));
  return {
    ...shape,
    rowHeights: Array.from({ length: count }, () => each),
  };
}

export function addTableRow(shape: TableShape, afterRow?: number): TableShape {
  const rows = shape.rowHeights.length;
  const insertAfter = Math.max(0, Math.min(rows, afterRow ?? rows));
  const refHeight = shape.rowHeights[Math.max(0, insertAfter - 1)] ?? 48;
  const nextRowHeights = [
    ...shape.rowHeights.slice(0, insertAfter),
    roundTableNumber(Math.max(MIN_TABLE_ROW_HEIGHT, refHeight)),
    ...shape.rowHeights.slice(insertAfter),
  ];
  const shiftedCells = shape.cells.map((cell) =>
    cell.row > insertAfter ? { ...cell, row: cell.row + 1 } : cell,
  );
  const newRow = insertAfter + 1;
  const defaultFontSize = shape.cells[0]?.fontSize ?? 20;
  for (let col = 1; col <= shape.columnWidths.length; col += 1) {
    shiftedCells.push({
      row: newRow,
      col,
      text: "",
      fontSize: defaultFontSize,
      color: "#111827",
      align: "center",
    });
  }
  return { ...shape, rowHeights: nextRowHeights, cells: shiftedCells };
}

export function removeTableRow(shape: TableShape, rowIndex: number): TableShape {
  if (shape.rowHeights.length <= 1) return shape;
  const clamped = Math.max(1, Math.min(shape.rowHeights.length, rowIndex));
  const nextRowHeights = shape.rowHeights.filter((_, index) => index + 1 !== clamped);
  const nextCells = shape.cells
    .filter((cell) => cell.row !== clamped)
    .map((cell) => (cell.row > clamped ? { ...cell, row: cell.row - 1 } : cell));
  return { ...shape, rowHeights: nextRowHeights, cells: nextCells };
}

export function addTableColumn(shape: TableShape, afterCol?: number): TableShape {
  const cols = shape.columnWidths.length;
  const insertAfter = Math.max(0, Math.min(cols, afterCol ?? cols));
  const refWidth = shape.columnWidths[Math.max(0, insertAfter - 1)] ?? 96;
  const nextColumnWidths = [
    ...shape.columnWidths.slice(0, insertAfter),
    roundTableNumber(Math.max(MIN_TABLE_COL_WIDTH, refWidth)),
    ...shape.columnWidths.slice(insertAfter),
  ];
  const shiftedCells = shape.cells.map((cell) =>
    cell.col > insertAfter ? { ...cell, col: cell.col + 1 } : cell,
  );
  const newCol = insertAfter + 1;
  const defaultFontSize = shape.cells[0]?.fontSize ?? 20;
  for (let row = 1; row <= shape.rowHeights.length; row += 1) {
    shiftedCells.push({
      row,
      col: newCol,
      text: "",
      fontSize: defaultFontSize,
      color: "#111827",
      align: "center",
    });
  }
  return { ...shape, columnWidths: nextColumnWidths, cells: shiftedCells };
}

export function removeTableColumn(shape: TableShape, colIndex: number): TableShape {
  if (shape.columnWidths.length <= 1) return shape;
  const clamped = Math.max(1, Math.min(shape.columnWidths.length, colIndex));
  const nextColumnWidths = shape.columnWidths.filter((_, index) => index + 1 !== clamped);
  const nextCells = shape.cells
    .filter((cell) => cell.col !== clamped)
    .map((cell) => (cell.col > clamped ? { ...cell, col: cell.col - 1 } : cell));
  return { ...shape, columnWidths: nextColumnWidths, cells: nextCells };
}

export function createDefaultTableShape(
  id: string,
  x: number,
  y: number,
  rows: number,
  cols: number,
  width: number,
  height: number,
): TableShape {
  const cellWidth = roundTableNumber(Math.max(MIN_TABLE_COL_WIDTH, width / Math.max(1, cols)));
  const cellHeight = roundTableNumber(Math.max(MIN_TABLE_ROW_HEIGHT, height / Math.max(1, rows)));
  const cells: TableCellData[] = [];
  for (let row = 1; row <= rows; row += 1) {
    for (let col = 1; col <= cols; col += 1) {
      cells.push({
        row,
        col,
        text: "",
        fontSize: 20,
        color: "#111827",
        align: "center",
      });
    }
  }
  return {
    id,
    type: "table",
    x: roundTableNumber(x),
    y: roundTableNumber(y),
    columnWidths: Array.from({ length: cols }, () => cellWidth),
    rowHeights: Array.from({ length: rows }, () => cellHeight),
    cells,
    fill: "#ffffff",
    stroke: "#111827",
    strokeWidth: 1.2,
    visible: true,
  };
}
