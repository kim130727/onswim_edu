import { ONS_MATH_TOKENS } from "@modu/student-renderer";
import type { AnswerInteractionType, AnswerKeyboard, AnswerRole, AnswerValueType, EditorShape, InputInteraction, InputStyle } from "../types/editorShape";
import type { ReactNode } from "react";
import { scalePathData } from "../utils/pathData";
import { KONVA_PREVIEW_FONT_FAMILY, normalizePreviewFontFamily } from "./fonts";
import { resolveAnswerBinding, type AnswerBindingOption } from "./answerReview";
import { estimateTextWidth, fitTextBoxToContent, fittedTextHeight } from "./converters";
import { InteractiveWidgetInspector } from "./InteractiveWidgetInspector";
import { RichMathTextEditor } from "./RichMathTextEditor";
import type { AlignMode, DistributeMode } from "./editor_ux/alignDistribute";
import type { LayerOrderAction } from "./editor_ux/layerOrder";
import { extractPolygonVertices } from "./editor_ux/polygonVertices";
import {
  addTableColumn,
  addTableRow,
  distributeTableColumnsEvenly,
  distributeTableRowsEvenly,
  getTableCell,
  MIN_TABLE_COL_WIDTH,
  MIN_TABLE_ROW_HEIGHT,
  removeTableColumn,
  removeTableRow,
  resizeTableProportionally,
  roundTableNumber,
  tableTotalHeight,
  tableTotalWidth,
  upsertTableCell,
} from "./tableUtils";

interface PropertyPanelProps {
  shape: EditorShape | null;
  selectedShapes?: EditorShape[];
  activeTableCell?: { shapeId: string; row: number; col: number } | null;
  onSelectTableCell?: (cell: { shapeId: string; row: number; col: number } | null) => void;
  answerOptions?: AnswerBindingOption[];
  canvas?: { width: number; height: number };
  onCanvasChange?: (next: { width: number; height: number }) => void;
  saveStatus: "saved" | "saving" | "unsaved" | "building" | "built" | "error";
  onChange: (patch: Partial<EditorShape>) => void;
  onScaleSelection?: (scalePercent: number) => void;
  onTextRoleChange: (role: string) => void;
  canGroup?: boolean;
  canUngroup?: boolean;
  onAlign?: (mode: AlignMode) => void;
  onDistribute?: (mode: DistributeMode) => void;
  onGroup?: () => void;
  onUngroup?: () => void;
  onReorderLayer?: (action: LayerOrderAction) => void;
  syncPanel?: ReactNode;
}

const CANVAS_PRESETS = [
  { label: "표준 정사각형 (640×640)", width: 640, height: 640 },
  { label: "넓은 정사각형 (800×800)", width: 800, height: 800 },
  { label: "컴팩트 정사각형 (480×480)", width: 480, height: 480 },
] as const;

export type { AnswerBindingOption } from "./answerReview";

export function PropertyPanel({
  shape,
  selectedShapes = [],
  activeTableCell = null,
  onSelectTableCell,
  answerOptions = [],
  canvas,
  onCanvasChange,
  saveStatus,
  onChange,
  onScaleSelection,
  onTextRoleChange,
  canGroup = false,
  canUngroup = false,
  onAlign,
  onDistribute,
  onGroup,
  onUngroup,
  onReorderLayer,
  syncPanel,
}: PropertyPanelProps) {
  if (!shape) {
    if (selectedShapes.length > 1) {
      return (
        <section className="konva-property-panel">
          <PropertyPanelTitle saveStatus={saveStatus} />
          <div className="konva-field-grid">
            {syncPanel && <div className="konva-field-wide">{syncPanel}</div>}
            <ReadOnlyField label="선택한 요소" value={`${selectedShapes.length}개`} />
            <NumberField label="크기 (%)" value={100} onChange={(scale) => onScaleSelection?.(scale)} />
            {(onAlign || onDistribute || onGroup || onUngroup || onReorderLayer) ? (
              <details className="konva-property-details konva-accordion-group konva-field-wide" open>
                <summary>정렬 · 균등 배치 · 그룹 · 순서</summary>
                <div className="konva-property-detail-grid">
                  {onAlign ? (
                    <div className="konva-field-wide">
                      <span className="konva-mini-label">정렬</span>
                      <div className="konva-ux-btn-grid">
                        <button type="button" className="konva-mini-btn" onClick={() => onAlign("left")}>왼쪽</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onAlign("centerH")}>가로중앙</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onAlign("right")}>오른쪽</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onAlign("top")}>위쪽</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onAlign("centerV")}>세로중앙</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onAlign("bottom")}>아래쪽</button>
                      </div>
                    </div>
                  ) : null}
                  {onDistribute && selectedShapes.length >= 3 ? (
                    <div className="konva-field-wide">
                      <span className="konva-mini-label">균등 배치</span>
                      <div className="konva-ux-btn-row">
                        <button type="button" className="konva-mini-btn" onClick={() => onDistribute("horizontal")}>가로 균등</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onDistribute("vertical")}>세로 균등</button>
                      </div>
                    </div>
                  ) : null}
                  {(canGroup || canUngroup) ? (
                    <div className="konva-field-wide konva-ux-btn-row">
                      {canGroup && onGroup ? <button type="button" className="konva-mini-btn" onClick={onGroup}>그룹화 (Ctrl+G)</button> : null}
                      {canUngroup && onUngroup ? <button type="button" className="konva-mini-btn" onClick={onUngroup}>그룹 해제</button> : null}
                    </div>
                  ) : null}
                  {onReorderLayer ? (
                    <div className="konva-field-wide">
                      <span className="konva-mini-label">레이어 순서</span>
                      <div className="konva-ux-btn-row">
                        <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("front")}>맨앞</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("forward")}>앞</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("backward")}>뒤</button>
                        <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("back")}>맨뒤</button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </details>
            ) : null}
            <TextPlacementFields shapes={selectedShapes} onChange={onTextRoleChange} />
          </div>
        </section>
      );
    }
    return (
      <section className="konva-property-panel">
        <PropertyPanelTitle saveStatus={saveStatus} />
        <div className="konva-field-grid">
          {syncPanel && <div className="konva-field-wide">{syncPanel}</div>}
          {canvas && onCanvasChange && (
            <details className="konva-property-details konva-accordion-group konva-field-wide" open>
              <summary>캔버스 크기 (정사각형 1:1 기준)</summary>
              <div className="konva-property-detail-grid">
                <NumberField
                  label="한 변 크기 (px)"
                  value={Math.round(Math.max(canvas.width, canvas.height))}
                  onChange={(size) => {
                    const side = Math.max(240, Math.min(1600, Math.round(size)));
                    onCanvasChange({ width: side, height: side });
                  }}
                />
                <ReadOnlyField
                  label="현재 비율"
                  value={`${Math.round(canvas.width)} × ${Math.round(canvas.height)}`}
                />
                <div className="konva-field-wide" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {CANVAS_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="inspector-lock-toggle"
                      aria-pressed={Math.round(canvas.width) === preset.width && Math.round(canvas.height) === preset.height}
                      onClick={() => onCanvasChange({ width: preset.width, height: preset.height })}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </details>
          )}
          <div className="konva-empty-state konva-field-wide">편집할 글자나 도형을 클릭하세요. 글자를 두 번 클릭하면 바로 수정할 수 있습니다. Shift를 누른 채 클릭하면 여러 요소를 함께 선택합니다.</div>
        </div>
      </section>
    );
  }

  return (
    <section className={`konva-property-panel${shape.locked ? " is-locked" : ""}`}>
      <PropertyPanelTitle saveStatus={saveStatus} />
      <div className="konva-field-grid">
        <div className="inspector-lock-bar konva-field-wide">
          <span
            className={`inspector-lock-badge ${shape.locked ? "locked" : "unlocked"}`}
            data-testid="inspector-lock-badge"
            role="status"
          >
            {shape.locked ? "🔒 잠금됨" : "🔓 편집 가능"}
          </span>
          <button
            type="button"
            className="inspector-lock-toggle"
            aria-pressed={Boolean(shape.locked)}
            onClick={() => onChange({ locked: !shape.locked } as Partial<EditorShape>)}
          >
            {shape.locked ? "잠금 해제" : "요소 잠금"}
          </button>
        </div>
        {syncPanel && <div className="konva-field-wide">{syncPanel}</div>}
        {isAnswerSlotShape(shape) ? (
          <details className="konva-property-details konva-accordion-group konva-field-wide" open>
            <summary>정답 입력칸 (Answer slot)</summary>
            <div className="konva-property-detail-grid">
              <AnswerSlotFields key={shape.id} shape={shape} answerOptions={answerOptions} onChange={onChange} />
            </div>
          </details>
        ) : null}
        {shape.type === "text" ? (
          <details className="konva-property-details konva-accordion-group konva-field-wide" open>
            <summary>텍스트 · 배치</summary>
            <div className="konva-property-detail-grid">
              <RichMathTextEditor label="내용" value={shape.text} onChange={(text) => onChange({ text } as Partial<EditorShape>)} />
              <TextPlacementFields shapes={[shape]} onChange={onTextRoleChange} />
              <NumberField label="글자 크기" value={shape.fontSize} onChange={(fontSize) => onChange({ fontSize } as Partial<EditorShape>)} />
              <NumberField label="줄 간격" value={shape.lineHeight ?? 1.25} onChange={(lineHeight) => onChange({ lineHeight } as Partial<EditorShape>)} />
              <NumberField label="글상자 너비" value={shape.width ?? 220} onChange={(width) => onChange({ width, sourceKind: "text_box" } as Partial<EditorShape>)} />
              <NumberField
                label="글상자 높이"
                value={shape.height ?? Math.round(fittedTextHeight(shape.text, shape.fontSize, shape.width ?? estimateTextWidth(shape.text, shape.fontSize), shape.lineHeight ?? 1.25, shape.fontFamily))}
                onChange={(height) => onChange({ height: height ? Math.max(12, height) : undefined, sourceKind: "text_box" } as Partial<EditorShape>)}
              />
              <SelectField
                label="가로 정렬"
                value={shape.align ?? "left"}
                options={["left", "center", "right"]}
                optionLabels={{ left: "왼쪽 정렬", center: "가운데 정렬", right: "오른쪽 정렬" }}
                onChange={(align) => onChange({ align: align as "left" | "center" | "right", sourceKind: "text_box" } as Partial<EditorShape>)}
              />
              <SelectField
                label="세로 정렬"
                value={shape.valign ?? "middle"}
                options={["top", "middle", "bottom"]}
                optionLabels={{ top: "상단 정렬", middle: "중앙 정렬", bottom: "하단 정렬" }}
                onChange={(valign) => onChange({ valign: valign as "top" | "middle" | "bottom", sourceKind: "text_box" } as Partial<EditorShape>)}
              />
              {!shape.interaction ? <div className="konva-field-wide">
                <div className="konva-placement-buttons konva-fit-buttons">
                  <button type="button" onClick={() => onChange(fitTextBoxToContent(shape, "width"))}>내용에 폭 맞추기</button>
                  <button type="button" onClick={() => onChange(fitTextBoxToContent(shape, "height"))}>내용에 높이 맞추기</button>
                  <button type="button" className="konva-fit-both-btn" onClick={() => onChange(fitTextBoxToContent(shape, "both"))}>내용에 폭·높이 맞추기</button>
                </div>
                <p className="konva-answer-hint">캔버스 손잡이(상/하/좌/우/모서리) 또는 위 수치 입력으로 글상자의 너비와 높이를 조절할 수 있습니다.</p>
              </div> : null}
            </div>
          </details>
        ) : null}
        {shape.type === "table" ? (() => {
          const rows = shape.rowHeights.length;
          const cols = shape.columnWidths.length;
          const activeRow = Math.max(1, Math.min(rows, activeTableCell?.shapeId === shape.id ? activeTableCell.row : 1));
          const activeCol = Math.max(1, Math.min(cols, activeTableCell?.shapeId === shape.id ? activeTableCell.col : 1));
          const activeCell = getTableCell(shape, activeRow, activeCol);
          const totalW = round(tableTotalWidth(shape));
          const totalH = round(tableTotalHeight(shape));
          const currentColW = round(shape.columnWidths[activeCol - 1] ?? 80);
          const currentRowH = round(shape.rowHeights[activeRow - 1] ?? 44);
          const applyTable = (nextTable: Extract<EditorShape, { type: "table" }>) => {
            onChange({
              columnWidths: nextTable.columnWidths,
              rowHeights: nextTable.rowHeights,
              cells: nextTable.cells,
            } as Partial<EditorShape>);
          };
          return (
            <details className="konva-property-details konva-accordion-group konva-field-wide" key={`${shape.id}-table`} open>
              <summary>표 · 셀 편집 ({rows}행 × {cols}열)</summary>
              <div className="konva-property-detail-grid">
                <p className="konva-answer-hint konva-field-wide">
                  캔버스에서 모서리·변 손잡이로 표 크기를, 내부 경계선 드래그로 칸 간격을 조절하세요. 셀을 더블클릭하면 바로 입력됩니다. (Tab: 다음 셀)
                </p>
                <NumberField
                  label="표 전체 너비"
                  value={totalW}
                  onChange={(nextW) => applyTable(resizeTableProportionally(shape, nextW, totalH))}
                />
                <NumberField
                  label="표 전체 높이"
                  value={totalH}
                  onChange={(nextH) => applyTable(resizeTableProportionally(shape, totalW, nextH))}
                />
                <div className="konva-field-wide konva-table-action-grid">
                  <button type="button" className="konva-mini-btn" onClick={() => applyTable(addTableRow(shape, activeRow))}>+ 행 추가</button>
                  <button
                    type="button"
                    className="konva-mini-btn"
                    disabled={rows <= 1}
                    onClick={() => {
                      applyTable(removeTableRow(shape, activeRow));
                      onSelectTableCell?.({ shapeId: shape.id, row: Math.max(1, Math.min(rows - 1, activeRow)), col: activeCol });
                    }}
                  >
                    - 행 삭제
                  </button>
                  <button type="button" className="konva-mini-btn" onClick={() => applyTable(addTableColumn(shape, activeCol))}>+ 열 추가</button>
                  <button
                    type="button"
                    className="konva-mini-btn"
                    disabled={cols <= 1}
                    onClick={() => {
                      applyTable(removeTableColumn(shape, activeCol));
                      onSelectTableCell?.({ shapeId: shape.id, row: activeRow, col: Math.max(1, Math.min(cols - 1, activeCol)) });
                    }}
                  >
                    - 열 삭제
                  </button>
                  <button type="button" className="konva-mini-btn" onClick={() => applyTable(distributeTableColumnsEvenly(shape))}>열 너비 균등</button>
                  <button type="button" className="konva-mini-btn" onClick={() => applyTable(distributeTableRowsEvenly(shape))}>행 높이 균등</button>
                </div>
                <SelectField
                  label="선택 행"
                  value={String(activeRow)}
                  options={Array.from({ length: rows }, (_, i) => String(i + 1))}
                  optionLabels={Object.fromEntries(Array.from({ length: rows }, (_, i) => [String(i + 1), `${i + 1}행`]))}
                  onChange={(val) => onSelectTableCell?.({ shapeId: shape.id, row: Number(val), col: activeCol })}
                />
                <SelectField
                  label="선택 열"
                  value={String(activeCol)}
                  options={Array.from({ length: cols }, (_, i) => String(i + 1))}
                  optionLabels={Object.fromEntries(Array.from({ length: cols }, (_, i) => [String(i + 1), `${i + 1}열`]))}
                  onChange={(val) => onSelectTableCell?.({ shapeId: shape.id, row: activeRow, col: Number(val) })}
                />
                <NumberField
                  label={`${activeCol}열 너비`}
                  value={currentColW}
                  onChange={(val) => {
                    const nextCols = shape.columnWidths.slice();
                    nextCols[activeCol - 1] = roundTableNumber(Math.max(MIN_TABLE_COL_WIDTH, val));
                    onChange({ columnWidths: nextCols } as Partial<EditorShape>);
                  }}
                />
                <NumberField
                  label={`${activeRow}행 높이`}
                  value={currentRowH}
                  onChange={(val) => {
                    const nextRows = shape.rowHeights.slice();
                    nextRows[activeRow - 1] = roundTableNumber(Math.max(MIN_TABLE_ROW_HEIGHT, val));
                    onChange({ rowHeights: nextRows } as Partial<EditorShape>);
                  }}
                />
                <label className="konva-field-wide">
                  <span>{`${activeRow}행 ${activeCol}열 내용 (글자/숫자)`}</span>
                  <textarea
                    rows={2}
                    value={activeCell.text}
                    placeholder="셀에 넣을 글자나 숫자를 입력하세요"
                    onChange={(event) => applyTable(upsertTableCell(shape, activeRow, activeCol, { text: event.target.value }))}
                  />
                </label>
                <NumberField
                  label="셀 글자 크기"
                  value={activeCell.fontSize}
                  onChange={(fontSize) => applyTable(upsertTableCell(shape, activeRow, activeCol, { fontSize: Math.max(8, fontSize) }))}
                />
                <SelectField
                  label="셀 정렬"
                  value={activeCell.align ?? "center"}
                  options={["left", "center", "right"]}
                  optionLabels={{ left: "왼쪽", center: "가운데", right: "오른쪽" }}
                  onChange={(align) => applyTable(upsertTableCell(shape, activeRow, activeCol, { align: align as "left" | "center" | "right" }))}
                />
                <TextField
                  label="셀 글자 색"
                  value={activeCell.color}
                  onChange={(color) => applyTable(upsertTableCell(shape, activeRow, activeCol, { color }))}
                />
                <TextField
                  label="셀 배경 색"
                  value={activeCell.fill ?? ""}
                  onChange={(fill) => applyTable(upsertTableCell(shape, activeRow, activeCol, { fill: fill.trim() || undefined }))}
                />
                <div className="konva-field-wide konva-table-swatch-row" aria-label="셀 배경 빠른 색">
                  {[
                    { label: "없음", value: undefined },
                    { label: "헤더 회색", value: "#f1f5f9" },
                    { label: "연초록", value: "#ecfdf5" },
                    { label: "연노랑", value: "#fef9c3" },
                    { label: "연파랑", value: "#eff6ff" },
                  ].map((swatch) => (
                    <button
                      key={swatch.label}
                      type="button"
                      className="konva-mini-btn"
                      style={swatch.value ? { background: swatch.value } : undefined}
                      onClick={() => applyTable(upsertTableCell(shape, activeRow, activeCol, { fill: swatch.value }))}
                    >
                      {swatch.label}
                    </button>
                  ))}
                </div>
              </div>
            </details>
          );
        })() : null}
        <details className="konva-property-details konva-accordion-group konva-field-wide" key={`${shape.id}-geo`} open={shape.type !== "text" && shape.type !== "table" ? true : undefined}>
          <summary>위치 · 크기</summary>
          <div className="konva-property-detail-grid">
            <ReadOnlyField label="요소 ID" value={shape.id} />
            <ReadOnlyField label="요소 유형" value={shape.type} />
            <NumberField label="가로 위치 (x)" value={shape.x} onChange={(x) => onChange({ x } as Partial<EditorShape>)} />
            <NumberField label="세로 위치 (y)" value={shape.y} onChange={(y) => onChange({ y } as Partial<EditorShape>)} />
            <NumberField label="회전 (°)" value={shape.rotation ?? 0} onChange={(rotation) => onChange({ rotation } as Partial<EditorShape>)} />
            <NumberField label="가로 기준점" value={shape.offsetX ?? 0} onChange={(offsetX) => onChange({ offsetX } as Partial<EditorShape>)} />
            <NumberField label="세로 기준점" value={shape.offsetY ?? 0} onChange={(offsetY) => onChange({ offsetY } as Partial<EditorShape>)} />
            {scalableShape(shape) && shape.type !== "baseTenBlock" ? (
              <NumberField label="크기 (%)" value={shapeScalePercent(shape)} onChange={(scale) => onChange(shapeScalePatch(shape, scale))} />
            ) : null}
            {shape.type === "rect" || shape.type === "image" || shape.type === "math" || shape.type === "baseTenBlock" || shape.type === "text" || shape.type === "interactiveWidget" ? (
              <>
                <NumberField label="너비" value={shape.width ?? 0} onChange={(width) => onChange({ width } as Partial<EditorShape>)} />
                <NumberField label="높이" value={shape.height ?? 0} onChange={(height) => onChange({ height } as Partial<EditorShape>)} />
              </>
            ) : null}
            {shape.type === "interactiveWidget" ? (
              <>
                <SelectField
                  label="위젯 유형"
                  value={shape.widget.kind}
                  options={["protractor_2d", "graph_2d", "voxel_3d", "solid_3d"]}
                  optionLabels={{
                    protractor_2d: "2D 각도기",
                    graph_2d: "2D 그래프",
                    voxel_3d: "3D 쌓기나무",
                    solid_3d: "3D 입체도형",
                  }}
                  onChange={(kind) =>
                    onChange({
                      widget: { ...shape.widget, kind: kind as typeof shape.widget.kind },
                    } as Partial<EditorShape>)
                  }
                />
                <SelectField
                  label="동작 모드"
                  value={shape.widget.mode ?? "sandbox"}
                  options={["sandbox", "graded"]}
                  optionLabels={{ sandbox: "탐구 도구(Sandbox)", graded: "조작 채점(Graded)" }}
                  onChange={(mode) =>
                    onChange({
                      widget: { ...shape.widget, mode: mode as "sandbox" | "graded" },
                    } as Partial<EditorShape>)
                  }
                />
                <InteractiveWidgetInspector
                  shape={shape}
                  onChangeWidget={(widget) => onChange({ widget } as Partial<EditorShape>)}
                />
              </>
            ) : null}
            {shape.type === "baseTenBlock" ? (
              <>
                <ReadOnlyField label="교구 유형" value={shape.kind} />
                <NumberField label="크기 (%)" value={baseTenScalePercent(shape)} onChange={(scale) => onChange(baseTenScalePatch(shape, scale))} />
                <NumberField label="깊이" value={shape.depth} onChange={(depth) => onChange({ depth } as Partial<EditorShape>)} />
              </>
            ) : null}
            {shape.type === "circle" ? (
              <>
                <NumberField label="반지름" value={shape.radius} onChange={(radius) => onChange({ radius } as Partial<EditorShape>)} />
                <ReadOnlyField label="지름" value={`${round(shape.radius * 2)} px`} />
              </>
            ) : null}
            {shape.type === "line" && shape.points.length >= 4 ? (
              <>
                <NumberField
                  label="선 길이"
                  value={lineLength(shape.points)}
                  onChange={(length) => onChange({ points: resizeLinePoints(shape.points, length) } as Partial<EditorShape>)}
                />
                <ReadOnlyField
                  label="각도"
                  value={`${Math.round(((Math.atan2(shape.points[shape.points.length - 1] - shape.points[1], shape.points[shape.points.length - 2] - shape.points[0]) * 180) / Math.PI + 360) % 360)}°`}
                />
              </>
            ) : null}
            {shape.type === "path" ? (() => {
              const poly = extractPolygonVertices(shape);
              return poly ? <ReadOnlyField label="다각형 꼭짓점" value={`${poly.vertices.length}개`} /> : null;
            })() : null}
            {shape.type === "connector" && shape.kind === "straight" ? (
              <NumberField
                label="선 길이"
                value={round(Math.hypot(shape.end.x - shape.start.x, shape.end.y - shape.start.y))}
                onChange={(length) => onChange({ end: resizeConnectorEnd(shape.start, shape.end, length) } as Partial<EditorShape>)}
              />
            ) : null}
            {onReorderLayer ? (
              <div className="konva-field-wide">
                <span className="konva-mini-label">레이어 순서</span>
                <div className="konva-ux-btn-row">
                  <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("front")}>맨앞</button>
                  <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("forward")}>앞</button>
                  <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("backward")}>뒤</button>
                  <button type="button" className="konva-mini-btn" onClick={() => onReorderLayer("back")}>맨뒤</button>
                </div>
              </div>
            ) : null}
          </div>
        </details>
        <details className="konva-property-details konva-accordion-group konva-field-wide" key={`${shape.id}-style`} open={shape.type === "math" || shape.type === "image" ? true : undefined}>
          <summary>스타일 · 서식</summary>
          <div className="konva-property-detail-grid">
            {"stroke" in shape ? (
              <div className="konva-field-wide">
                <span className="konva-mini-label">Modern Math 빠른 색상 (선)</span>
                <div className="konva-swatch-row">
                  {ONS_MATH_TOKENS.light.swatches.map((swatch) => (
                    <button
                      key={`stroke-${swatch.key}`}
                      type="button"
                      className={`konva-swatch-btn${shape.stroke === swatch.stroke ? " is-active" : ""}`}
                      title={`${swatch.label} 선`}
                      style={{ background: swatch.stroke }}
                      onClick={() => onChange({ stroke: swatch.stroke } as Partial<EditorShape>)}
                    />
                  ))}
                </div>
              </div>
            ) : null}
            {"fill" in shape && shape.type !== "text" && shape.type !== "math" ? (
              <div className="konva-field-wide">
                <span className="konva-mini-label">Modern Math 파스텔 채우기</span>
                <div className="konva-swatch-row">
                  <button
                    type="button"
                    className={`konva-mini-btn${!shape.fill || shape.fill === "none" || shape.fill === "transparent" ? " is-active" : ""}`}
                    onClick={() => onChange({ fill: "none" } as Partial<EditorShape>)}
                  >
                    없음
                  </button>
                  {ONS_MATH_TOKENS.light.swatches.map((swatch) => (
                    <button
                      key={`fill-${swatch.key}`}
                      type="button"
                      className={`konva-swatch-btn${shape.fill === swatch.fill ? " is-active" : ""}`}
                      title={`${swatch.label} 채우기`}
                      style={{ background: swatch.fill, borderColor: swatch.stroke }}
                      onClick={() => onChange({ fill: swatch.fill } as Partial<EditorShape>)}
                    />
                  ))}
                </div>
              </div>
            ) : null}
            {"fill" in shape ? <TextField label="채우기 색" value={shape.fill ?? ""} onChange={(fill) => onChange({ fill } as Partial<EditorShape>)} /> : null}
            {"stroke" in shape ? (
              <TextField label="선 색" value={shape.stroke ?? ""} onChange={(stroke) => onChange({ stroke } as Partial<EditorShape>)} />
            ) : null}
            {"strokeWidth" in shape ? (
              <>
                <NumberField
                  label="선 두께"
                  value={shape.strokeWidth ?? 1}
                  onChange={(strokeWidth) => onChange({ strokeWidth } as Partial<EditorShape>)}
                />
                <div className="konva-field-wide konva-ux-btn-row">
                  {[1, 1.5, 2, 3].map((w) => (
                    <button
                      key={`sw-${w}`}
                      type="button"
                      className={`konva-mini-btn${(shape.strokeWidth ?? 1) === w ? " is-active" : ""}`}
                      onClick={() => onChange({ strokeWidth: w } as Partial<EditorShape>)}
                    >
                      {w}px
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {shape.type === "line" || shape.type === "connector" || shape.type === "path" || shape.type === "rect" || shape.type === "circle" ? (
              <>
                <TextField
                  label="점선 간격"
                  value={shape.strokeDasharray ?? ""}
                  onChange={(strokeDasharray) => onChange({ strokeDasharray } as Partial<EditorShape>)}
                />
                <div className="konva-field-wide konva-ux-btn-row">
                  <button
                    type="button"
                    className={`konva-mini-btn${!shape.strokeDasharray ? " is-active" : ""}`}
                    onClick={() => onChange({ strokeDasharray: undefined } as Partial<EditorShape>)}
                  >
                    실선
                  </button>
                  <button
                    type="button"
                    className={`konva-mini-btn${shape.strokeDasharray === "6 4" ? " is-active" : ""}`}
                    onClick={() => onChange({ strokeDasharray: "6 4" } as Partial<EditorShape>)}
                  >
                    짧은 점선
                  </button>
                  <button
                    type="button"
                    className={`konva-mini-btn${shape.strokeDasharray === "8 7" ? " is-active" : ""}`}
                    onClick={() => onChange({ strokeDasharray: "8 7" } as Partial<EditorShape>)}
                  >
                    점선
                  </button>
                </div>
              </>
            ) : null}
            {shape.type === "text" ? (
              <TextField
                label="글꼴"
                value={normalizePreviewFontFamily(shape.fontFamily)}
                onChange={(fontFamily) => onChange({ fontFamily } as Partial<EditorShape>)}
              />
            ) : null}
            {shape.type === "math" ? (
              <>
                <TextAreaField label="수식 (LaTeX)" value={shape.latex} onChange={(latex) => onChange({ latex } as Partial<EditorShape>)} />
                <NumberField label="수식 크기" value={shape.fontSize ?? 28} onChange={(fontSize) => onChange({ fontSize } as Partial<EditorShape>)} />
              </>
            ) : null}
            {shape.type === "image" ? <TextAreaField label="이미지 주소" value={shape.src} onChange={(src) => onChange({ src } as Partial<EditorShape>)} /> : null}
          </div>
        </details>
      </div>
    </section>
  );
}

function TextPlacementFields({ shapes, onChange }: { shapes: EditorShape[]; onChange: (role: string) => void }) {
  const texts = shapes.filter((shape) => shape.type === "text");
  if (!texts.length) return null;
  const placement = (text: Extract<EditorShape, { type: "text" }>) => {
    if (text.semanticRoleSource !== "explicit") return "auto";
    return text.semanticRole === "instruction" ? "question" : text.semanticRole || "auto";
  };
  const current = placement(texts[0]);
  const mixed = texts.some((text) => placement(text) !== current);
  const options = [
    { role: "question", label: "문제 상단", hint: "학생 앱 문제 화면의 상단 지문 영역에 표시합니다." },
    { role: "canvas", label: "문제 캔버스", hint: "수식·단위·풀이 그림처럼 학생 앱 캔버스 안에 그대로 표시합니다." },
    { role: "answer_prompt", label: "정답 영역 지문", hint: "정답 패널의 선택지·입력칸 위에 표시합니다." },
    { role: "choice", label: "정답 선택지", hint: "학생 앱 정답 패널의 선택지로 표시합니다. 정답 검수에서 연결을 확인하세요." },
    { role: "diagram_label", label: "도형 라벨", hint: "점 이름·길이처럼 도형에 붙어 함께 움직여야 하는 설명입니다." },
    { role: "auto", label: "자동 판단", hint: "기존 구조에 따라 표시 위치를 판단합니다. 새 문항에는 명시적 지정을 권장합니다." },
  ];
  return (
    <div className="konva-text-placement konva-field-wide">
      <span>학생 앱 표시 영역{shapes.length > 1 ? ` · 글자 ${texts.length}개에 적용` : ""}</span>
      <div className="konva-placement-buttons" role="group" aria-label="텍스트 표시 위치">
        {options.map((option) => (
          <button type="button" key={option.role} data-placement={option.role}
            aria-pressed={!mixed && current === option.role} title={option.hint}
            onClick={() => onChange(option.role === "auto" ? "" : option.role === "question" ? "top" : option.role)}>{option.label}</button>
        ))}
      </div>
      <p aria-live="polite">{mixed ? "표시 위치가 서로 다릅니다. 버튼을 누르면 한 번에 변경됩니다." : options.find((option) => option.role === current)?.hint ?? `기존 역할: ${texts[0].semanticRole}`}</p>
      {shapes.length > texts.length ? <p>함께 선택한 도형은 변경하지 않습니다.</p> : null}
      <p>Shift + 클릭으로 여러 글자를 선택해 한 번에 지정할 수 있습니다.</p>
    </div>
  );
}

function AnswerSlotFields({
  shape,
  answerOptions,
  onChange,
}: {
  shape: EditorShape;
  answerOptions: AnswerBindingOption[];
  onChange: (patch: Partial<EditorShape>) => void;
}) {
  const interaction = shape.interaction;
  const inputStyle = shape.input_style;
  const enabled = Boolean(interaction);
  const selectedAnswerOption = interaction ? selectedAnswerBinding(interaction, answerOptions) : null;
  return (
    <>
      <CheckboxField
        label="답 입력·선택 기능 사용"
        checked={enabled}
        onChange={(checked) =>
          onChange(
            checked
              ? ({
                  interaction: interaction ?? defaultInteractionForShape(shape, answerOptions),
                  input_style: inputStyle ?? defaultInputStyle(),
                } as Partial<EditorShape>)
              : ({ interaction: undefined, input_style: undefined } as Partial<EditorShape>),
          )
        }
      />
      {interaction ? <AnswerBindingFields
        interaction={interaction}
        answerOptions={answerOptions}
        selectedAnswerOption={selectedAnswerOption}
        onChange={onChange}
      /> : <p className="konva-answer-hint konva-field-wide">학생이 이 요소에 답을 입력하거나 선택해야 할 때 켜세요.</p>}
      {interaction ? (
        <>
          <SelectField
            label="입력 방식"
            value={interaction.type}
            options={["input", "select"]}
            optionLabels={{ input: "직접 입력", select: "클릭하여 선택" }}
            onChange={(type) => onChange({ interaction: { ...interaction, type: type as AnswerInteractionType } } as Partial<EditorShape>)}
          />
          <SelectField
            label="역할"
            value={interaction.role}
            options={["answer", "result", "intermediate", "carry", "blank", "choice"]}
            optionLabels={{ answer: "최종 정답", result: "계산 결과", intermediate: "중간 풀이", carry: "받아올림", blank: "빈칸", choice: "선택지" }}
            onChange={(role) => onChange({ interaction: { ...interaction, role: role as AnswerRole } } as Partial<EditorShape>)}
          />
        </>
      ) : null}
      {interaction || inputStyle ? (
        <details className="konva-property-details">
          <summary>입력 상세 설정 · 글자 서식</summary>
          <div className="konva-property-detail-grid">
          {interaction ? (<>
          <SelectField
            label="값 형식"
            value={interaction.value_type}
            options={["digit", "integer", "decimal", "fraction", "text", "choice", "select"]}
            onChange={(value_type) => onChange({ interaction: { ...interaction, value_type: value_type as AnswerValueType } } as Partial<EditorShape>)}
          />
          <NumberField
            label="최대 길이"
            value={interaction.max_length ?? 1}
            onChange={(max_length) => onChange({ interaction: { ...interaction, max_length: Math.max(1, Math.round(max_length)) } } as Partial<EditorShape>)}
          />
          <NumberField
            label="순서"
            value={interaction.order ?? 0}
            onChange={(order) => onChange({ interaction: { ...interaction, order: Math.max(0, Math.round(order)) } } as Partial<EditorShape>)}
          />
          <TextField
            label="그룹"
            value={interaction.group_id ?? ""}
            onChange={(group_id) => onChange({ interaction: { ...interaction, group_id } } as Partial<EditorShape>)}
          />
          <TextField
            label="선택 값"
            value={interaction.choice_value === undefined ? "" : String(interaction.choice_value)}
            onChange={(choice_value) => onChange({ interaction: { ...interaction, choice_value } } as Partial<EditorShape>)}
          />
          <SelectField
            label="키보드"
            value={interaction.keyboard ?? "number"}
            options={["number", "decimal", "fraction", "text", "none"]}
            onChange={(keyboard) => onChange({ interaction: { ...interaction, keyboard: keyboard as AnswerKeyboard } } as Partial<EditorShape>)}
          />
          <CheckboxField
            label="제출 포함"
            checked={interaction.include_in_submission ?? true}
            onChange={(include_in_submission) => onChange({ interaction: { ...interaction, include_in_submission } } as Partial<EditorShape>)}
          />
          <CheckboxField
            label="자동 이동"
            checked={interaction.auto_advance ?? false}
            onChange={(auto_advance) => onChange({ interaction: { ...interaction, auto_advance } } as Partial<EditorShape>)}
          />
        </>
      ) : null}
      {inputStyle ? (
        <>
          <SelectField
            label="글자 크기"
            value={inputStyle.font_size_mode ?? "auto"}
            options={["auto", "fixed"]}
            onChange={(font_size_mode) => onChange({ input_style: { ...inputStyle, font_size_mode: font_size_mode as InputStyle["font_size_mode"] } } as Partial<EditorShape>)}
          />
          <NumberField
            label="미세 조절"
            value={inputStyle.font_size_adjust ?? 0}
            onChange={(font_size_adjust) => onChange({ input_style: { ...inputStyle, font_size_adjust } } as Partial<EditorShape>)}
          />
          <NumberField
            label="고정 크기"
            value={inputStyle.font_size ?? 32}
            onChange={(font_size) => onChange({ input_style: { ...inputStyle, font_size } } as Partial<EditorShape>)}
          />
          <NumberField
            label="안쪽 여백"
            value={inputStyle.padding ?? 6}
            onChange={(padding) => onChange({ input_style: { ...inputStyle, padding: Math.max(0, padding) } } as Partial<EditorShape>)}
          />
          <TextField
            label="글자색"
            value={inputStyle.text_color ?? "#222222"}
            onChange={(text_color) => onChange({ input_style: { ...inputStyle, text_color } } as Partial<EditorShape>)}
          />
        </>
      ) : null}
          </div>
        </details>
      ) : null}
    </>
  );
}

function AnswerBindingFields({
  interaction,
  answerOptions,
  selectedAnswerOption,
  onChange,
}: {
  interaction: InputInteraction | undefined;
  answerOptions: AnswerBindingOption[];
  selectedAnswerOption: AnswerBindingOption | null;
  onChange: (patch: Partial<EditorShape>) => void;
}) {
  if (!interaction) {
    return <ReadOnlyField label="정답 연결" value="입력 기능을 켜면 정답 값을 볼 수 있습니다" />;
  }

  if (interaction.role !== "answer") {
    return <ReadOnlyField label="정답 연결" value="역할을 answer로 바꾸면 정답 값을 볼 수 있습니다" />;
  }

  return (
    <>
      {answerOptions.length ? (
        <SelectField
          label="정답"
          value={selectedAnswerOption ? String(selectedAnswerOption.index) : ""}
          options={["", ...answerOptions.map((option) => String(option.index))]}
          optionLabels={{
            "": "연결 안 함",
            ...Object.fromEntries(answerOptions.map((option) => [String(option.index), option.label])),
          }}
          onChange={(value) => {
            const answer_key_index = value === "" ? undefined : Number(value);
            const option = answerOptions.find((item) => item.index === answer_key_index);
            onChange({
              interaction: {
                ...interaction,
                answer_key_index,
                answer_ref: option?.ref,
                order: option ? option.index : interaction.order ?? 0,
                group_id: interaction.group_id || "final_answer",
              },
            } as Partial<EditorShape>);
          }}
        />
      ) : (
        <ReadOnlyField label="정답" value="연결할 answer_key가 없습니다" />
      )}
      <ReadOnlyField label="정답 값" value={answerValueLabel(selectedAnswerOption, interaction)} />
      {selectedAnswerOption?.unit ? <ReadOnlyField label="정답 단위" value={selectedAnswerOption.unit} /> : null}
      <ReadOnlyField label="정답 연결 상태" value={answerBindingStatusLabel(selectedAnswerOption, interaction, answerOptions)} />
    </>
  );
}

function selectedAnswerBinding(interaction: InputInteraction, answerOptions: AnswerBindingOption[]): AnswerBindingOption | null {
  return resolveAnswerBinding(interaction, answerOptions).option;
}

function answerValueLabel(option: AnswerBindingOption | null, interaction: InputInteraction): string {
  if (option) return option.value;
  if (interaction.answer_ref) return `연결 ref: ${interaction.answer_ref}`;
  if (typeof interaction.answer_key_index === "number") return `연결 index: ${interaction.answer_key_index}`;
  if (typeof interaction.order === "number") return `순서 ${interaction.order}에 해당하는 answer_key를 찾지 못했습니다`;
  return "연결 안 함";
}

function answerBindingStatusLabel(
  option: AnswerBindingOption | null,
  interaction: InputInteraction,
  answerOptions: AnswerBindingOption[],
): string {
  if (option) {
    const parts = [`answer_key[${option.index}]`];
    if (option.ref) parts.push(option.ref);
    if (typeof interaction.order === "number") parts.push(`order ${interaction.order}`);
    return parts.join(" · ");
  }
  if (!answerOptions.length) return "현재 문제에서 answer_key를 찾지 못했습니다";
  if (interaction.answer_ref) return `저장된 ref(${interaction.answer_ref})와 일치하는 answer_key가 없습니다`;
  if (typeof interaction.answer_key_index === "number") {
    return `저장된 index(${interaction.answer_key_index})와 일치하는 answer_key가 없습니다`;
  }
  if (typeof interaction.order === "number") return `order ${interaction.order} 기준으로 연결 후보가 없습니다`;
  return "콤보박스에서 연결할 정답을 선택하세요";
}

function PropertyPanelTitle({ saveStatus }: { saveStatus: PropertyPanelProps["saveStatus"] }) {
  return (
    <div className="panel-title konva-property-title">
      <span>편집</span>
      <span className={`konva-save-status ${saveStatus}`} aria-live="polite">
        {statusLabel(saveStatus)}
      </span>
    </div>
  );
}

function statusLabel(saveStatus: PropertyPanelProps["saveStatus"]): string {
  if (saveStatus === "saving") return "저장 중…";
  if (saveStatus === "unsaved") return "수정됨";
  if (saveStatus === "building") return "화면 생성 중…";
  if (saveStatus === "built") return "반영 완료";
  if (saveStatus === "error") return "확인 필요";
  return "저장됨";
}

function isAnswerSlotShape(shape: EditorShape): boolean {
  return shape.type === "rect" || shape.type === "circle" || shape.type === "path" || shape.type === "text";
}

function defaultInteractionForShape(shape: EditorShape, answerOptions: AnswerBindingOption[] = []): InputInteraction {
  const singleAnswer = answerOptions.length === 1 ? answerOptions[0] : null;
  const firstAnswer = singleAnswer ?? answerOptions[0] ?? null;
  if (shape.type === "circle" || shape.type === "path") {
    return {
      type: "select",
      role: "choice",
      value_type: "choice",
      choice_value: shape.id,
      include_in_submission: true,
      order: 0,
      group_id: "shape_choice",
      keyboard: "none",
    };
  }
  return {
    type: "input",
    role: "answer",
    value_type: "integer",
    max_length: 64,
    include_in_submission: true,
    order: firstAnswer?.index ?? 0,
    group_id: "final_answer",
    answer_key_index: firstAnswer?.index,
    answer_ref: firstAnswer?.ref,
    auto_advance: false,
    keyboard: "number",
  };
}

function defaultInputStyle(): InputStyle {
  return {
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
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <label className="konva-field">
      <span>{label}</span>
      <input value={value} readOnly />
    </label>
  );
}

function CheckboxField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="konva-field konva-field-wide konva-checkbox-field">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  optionLabels = {},
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  optionLabels?: Record<string, string>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="konva-field">
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {optionLabels[option] ?? option}
          </option>
        ))}
      </select>
    </label>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="konva-field">
      <span>{label}</span>
      <input type="number" value={round(value)} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="konva-field">
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function TextAreaField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="konva-field konva-field-wide">
      <span>{label}</span>
      <textarea aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function round(value?: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

function lineLength(points: number[]): number {
  let total = 0;
  for (let i = 0; i + 3 < points.length; i += 2) {
    total += Math.hypot(points[i + 2] - points[i], points[i + 3] - points[i + 1]);
  }
  return round(total);
}

function resizeLinePoints(points: number[], nextLength: number): number[] {
  if (points.length < 4) return points;
  const target = Math.max(1, Number.isFinite(nextLength) ? nextLength : 1);
  const current = lineLength(points);
  const startX = points[0];
  const startY = points[1];
  if (current <= 0) {
    return [startX, startY, round(startX + target), startY, ...points.slice(4)];
  }
  const ratio = target / current;
  const resized = [...points];
  for (let i = 2; i + 1 < resized.length; i += 2) {
    resized[i] = round(startX + (points[i] - startX) * ratio);
    resized[i + 1] = round(startY + (points[i + 1] - startY) * ratio);
  }
  return resized;
}

function resizeConnectorEnd(
  start: { x: number; y: number },
  end: { x: number; y: number },
  nextLength: number,
): { x: number; y: number } {
  const target = Math.max(1, Number.isFinite(nextLength) ? nextLength : 1);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const current = Math.hypot(dx, dy);
  if (current <= 0) {
    return { x: round(start.x + target), y: start.y };
  }
  const ratio = target / current;
  return {
    x: round(start.x + dx * ratio),
    y: round(start.y + dy * ratio),
  };
}

function scalableShape(shape: EditorShape): shape is Extract<EditorShape, { type: "rect" | "circle" | "path" | "image" | "math" | "baseTenBlock" }> {
  return shape.type === "rect" || shape.type === "circle" || shape.type === "path" || shape.type === "image" || shape.type === "math" || shape.type === "baseTenBlock";
}

function shapeScalePercent(shape: Extract<EditorShape, { type: "rect" | "circle" | "path" | "image" | "math" }>): number {
  const base = shapeBaseSize(shape);
  if (shape.type === "circle") return round((shape.radius / base.radius) * 100);
  return round((shape.width / base.width) * 100);
}

function shapeScalePatch(shape: Extract<EditorShape, { type: "rect" | "circle" | "path" | "image" | "math" }>, scalePercent: number): Partial<EditorShape> {
  const base = shapeBaseSize(shape);
  const scale = Math.max(1, Number.isFinite(scalePercent) ? scalePercent : 100) / 100;
  if (shape.type === "circle") {
    return { radius: round(base.radius * scale) } as Partial<EditorShape>;
  }
  const nextWidth = round(base.width * scale);
  const nextHeight = round(base.height * scale);
  if (shape.type === "path") {
    const scaleX = shape.width ? nextWidth / shape.width : 1;
    const scaleY = shape.height ? nextHeight / shape.height : 1;
    return {
      width: nextWidth,
      height: nextHeight,
      d: scalePathData(shape.d, scaleX, scaleY),
      adjustment: shape.adjustment ? { x: round(shape.adjustment.x * scaleX), y: round(shape.adjustment.y * scaleY) } : undefined,
    } as Partial<EditorShape>;
  }
  return {
    width: nextWidth,
    height: nextHeight,
  } as Partial<EditorShape>;
}

function shapeBaseSize(shape: Extract<EditorShape, { type: "rect" | "circle" | "path" | "image" | "math" }>): { width: number; height: number; radius: number } {
  if (shape.type === "circle") return { width: 140, height: 140, radius: 70 };
  if (shape.type === "math") return { width: 260, height: 72, radius: 0 };
  if (shape.type === "path") return { width: 180, height: 120, radius: 0 };
  if (shape.type === "image") return { width: 180, height: 120, radius: 0 };
  return { width: 180, height: 96, radius: 0 };
}

function baseTenScalePercent(shape: Extract<EditorShape, { type: "baseTenBlock" }>): number {
  const dimensions = baseTenBaseDimensions(shape.kind);
  return round((shape.width / dimensions.width) * 100);
}

function baseTenScalePatch(shape: Extract<EditorShape, { type: "baseTenBlock" }>, scalePercent: number): Partial<EditorShape> {
  const dimensions = baseTenBaseDimensions(shape.kind);
  const scale = Math.max(1, Number.isFinite(scalePercent) ? scalePercent : 100) / 100;
  return {
    width: round(dimensions.width * scale),
    height: round(dimensions.height * scale),
    depth: round(dimensions.depth * scale),
  } as Partial<EditorShape>;
}

function baseTenBaseDimensions(kind: Extract<EditorShape, { type: "baseTenBlock" }>["kind"]): { width: number; height: number; depth: number } {
  switch (kind) {
      case "thousand":
        return { width: 120, height: 120, depth: 84.85 };
      case "hundred":
        return { width: 120, height: 120, depth: 8.5 };
      case "ten":
      return { width: 12, height: 120, depth: 8.5 };
    case "one":
      return { width: 24, height: 24, depth: 16.97 };
  }
}
