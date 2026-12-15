import { InteractiveWidgetInspector } from "../../konva_editor/InteractiveWidgetInspector";
import type { EditorShape } from "../../types/editorShape";
import type { AlignMode, ReorderDirection, StudioCommand } from "../core/commands";
import { defaultWidgetRegistry } from "./registry";

export interface WidgetInspectorPanelProps {
  selectedShapes: EditorShape[];
  onDispatch: (command: StudioCommand, label: string) => void;
}

export function WidgetInspectorPanel({ selectedShapes, onDispatch }: WidgetInspectorPanelProps) {
  if (selectedShapes.length === 0) {
    return <div className="v2-empty">캔버스나 레이어에서 객체를 선택하면 속성을 편집할 수 있습니다.</div>;
  }

  if (selectedShapes.length > 1) {
    const ids = selectedShapes.map((s) => s.id);
    const alignButtons: { mode: AlignMode; label: string }[] = [
      { mode: "left", label: "좌" },
      { mode: "center", label: "가운데" },
      { mode: "right", label: "우" },
      { mode: "top", label: "상" },
      { mode: "middle", label: "중앙" },
      { mode: "bottom", label: "하" },
    ];
    return (
      <div data-testid="v2-multi-inspector">
        <div className="v2-section-title">다중 선택 ({selectedShapes.length}개)</div>
        <div className="v2-row" style={{ flexWrap: "wrap", marginBottom: 10 }}>
          {alignButtons.map((btn) => (
            <button
              key={btn.mode}
              type="button"
              className="v2-btn"
              onClick={() => onDispatch({ type: "widget.align", ids, mode: btn.mode }, `정렬 (${btn.label})`)}
            >
              {btn.label}
            </button>
          ))}
        </div>
        <div className="v2-row" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className="v2-btn"
            onClick={() => onDispatch({ type: "widget.group", ids }, "그룹화")}
          >
            그룹화
          </button>
          <button
            type="button"
            className="v2-btn"
            onClick={() => onDispatch({ type: "widget.toggleLock", ids }, "잠금 전환")}
          >
            잠금 전환
          </button>
          <button
            type="button"
            className="v2-btn"
            style={{ color: "var(--v2-danger)" }}
            onClick={() => onDispatch({ type: "widget.remove", ids }, "선택 삭제")}
          >
            삭제
          </button>
        </div>
      </div>
    );
  }

  const shape = selectedShapes[0];
  const issues = defaultWidgetRegistry.validate(shape);
  const locked = Boolean(shape.locked);

  const update = (patch: Partial<EditorShape>, label: string) => {
    onDispatch({ type: "widget.update", id: shape.id, patch }, label);
  };

  const reorder = (direction: ReorderDirection, label: string) => {
    onDispatch({ type: "widget.reorder", id: shape.id, direction }, label);
  };

  return (
    <div data-testid="v2-widget-inspector">
      <div className="v2-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <span className="v2-badge v2-badge-primary">{shape.type}</span>
        <span style={{ fontSize: "0.74rem", color: "var(--v2-text-muted)" }}>{shape.id}</span>
      </div>

      {issues.length > 0 ? (
        <div className="v2-alert v2-alert-warn">
          {issues.map((issue, idx) => (
            <div key={idx}>{issue.message}</div>
          ))}
        </div>
      ) : null}

      <div className="v2-row" style={{ marginBottom: 10 }}>
        <button
          type="button"
          className={`v2-btn ${locked ? "v2-btn-active" : ""}`}
          onClick={() => onDispatch({ type: "widget.toggleLock", ids: [shape.id] }, "잠금 전환")}
        >
          {locked ? "잠금 해제" : "잠금"}
        </button>
        <button
          type="button"
          className="v2-btn"
          onClick={() => onDispatch({ type: "widget.toggleVisible", ids: [shape.id] }, "표시 전환")}
        >
          {shape.visible === false ? "보이기" : "숨기기"}
        </button>
        <button
          type="button"
          className="v2-btn"
          style={{ color: "var(--v2-danger)" }}
          disabled={locked}
          onClick={() => onDispatch({ type: "widget.remove", ids: [shape.id] }, "객체 삭제")}
        >
          삭제
        </button>
      </div>

      <div className="v2-section-title">위치 및 크기</div>
      <div className="v2-grid-2">
        <label className="v2-field">
          <span className="v2-field-label">X</span>
          <input
            type="number"
            className="v2-input"
            disabled={locked}
            value={Math.round(shape.x)}
            onChange={(e) => update({ x: Number(e.target.value) || 0 }, "X 좌표 변경")}
          />
        </label>
        <label className="v2-field">
          <span className="v2-field-label">Y</span>
          <input
            type="number"
            className="v2-input"
            disabled={locked}
            value={Math.round(shape.y)}
            onChange={(e) => update({ y: Number(e.target.value) || 0 }, "Y 좌표 변경")}
          />
        </label>
      </div>

      {"width" in shape && "height" in shape && shape.width !== undefined && shape.height !== undefined ? (
        <div className="v2-grid-2">
          <label className="v2-field">
            <span className="v2-field-label">너비</span>
            <input
              type="number"
              className="v2-input"
              disabled={locked}
              min={8}
              value={Math.round(shape.width)}
              onChange={(e) =>
                onDispatch(
                  {
                    type: "widget.resize",
                    id: shape.id,
                    width: Math.max(8, Number(e.target.value) || 8),
                    height: Math.max(8, Math.round(shape.height ?? 40)),
                  },
                  "너비 변경",
                )
              }
            />
          </label>
          <label className="v2-field">
            <span className="v2-field-label">높이</span>
            <input
              type="number"
              className="v2-input"
              disabled={locked}
              min={8}
              value={Math.round(shape.height)}
              onChange={(e) =>
                onDispatch(
                  {
                    type: "widget.resize",
                    id: shape.id,
                    width: Math.max(8, Math.round(shape.width ?? 80)),
                    height: Math.max(8, Number(e.target.value) || 8),
                  },
                  "높이 변경",
                )
              }
            />
          </label>
        </div>
      ) : null}

      {shape.type === "circle" ? (
        <label className="v2-field">
          <span className="v2-field-label">반지름</span>
          <input
            type="number"
            className="v2-input"
            disabled={locked}
            min={4}
            value={Math.round(shape.radius)}
            onChange={(e) => update({ radius: Math.max(4, Number(e.target.value) || 4) }, "반지름 변경")}
          />
        </label>
      ) : null}

      <div className="v2-section-title">수학 · 교구 속성</div>

      {shape.type === "text" ? (
        <>
          <label className="v2-field">
            <span className="v2-field-label">텍스트 내용</span>
            <textarea
              className="v2-textarea"
              rows={3}
              disabled={locked}
              value={shape.text}
              onChange={(e) => update({ text: e.target.value }, "텍스트 수정")}
            />
          </label>
          <div className="v2-grid-2">
            <label className="v2-field">
              <span className="v2-field-label">글자 크기</span>
              <input
                type="number"
                className="v2-input"
                disabled={locked}
                min={8}
                max={96}
                value={shape.fontSize}
                onChange={(e) => update({ fontSize: Math.max(8, Number(e.target.value) || 16) }, "글자 크기 변경")}
              />
            </label>
            <label className="v2-field">
              <span className="v2-field-label">정렬</span>
              <select
                className="v2-select"
                disabled={locked}
                value={shape.align ?? "left"}
                onChange={(e) =>
                  update({ align: e.target.value as "left" | "center" | "right" }, "텍스트 정렬 변경")
                }
              >
                <option value="left">왼쪽</option>
                <option value="center">가운데</option>
                <option value="right">오른쪽</option>
              </select>
            </label>
          </div>
        </>
      ) : null}

      {shape.type === "math" ? (
        <>
          <label className="v2-field">
            <span className="v2-field-label">LaTeX 수식</span>
            <input
              type="text"
              className="v2-input"
              disabled={locked}
              value={shape.latex}
              onChange={(e) => update({ latex: e.target.value }, "수식 LaTeX 수정")}
            />
          </label>
          <label className="v2-field">
            <span className="v2-field-label">수식 크기</span>
            <input
              type="number"
              className="v2-input"
              disabled={locked}
              min={10}
              max={96}
              value={shape.fontSize ?? 24}
              onChange={(e) => update({ fontSize: Math.max(10, Number(e.target.value) || 24) }, "수식 크기 변경")}
            />
          </label>
        </>
      ) : null}

      {shape.type === "baseTenBlock" ? (
        <label className="v2-field">
          <span className="v2-field-label">수 모형 단위</span>
          <select
            className="v2-select"
            disabled={locked}
            value={shape.kind}
            onChange={(e) =>
              update(
                { kind: e.target.value as "thousand" | "hundred" | "ten" | "one" },
                "수 모형 단위 변경",
              )
            }
          >
            <option value="thousand">천 모형 (1000)</option>
            <option value="hundred">백 모형 (100)</option>
            <option value="ten">십 모형 (10)</option>
            <option value="one">일 모형 (1)</option>
          </select>
        </label>
      ) : null}

      {shape.type === "table" ? (
        <div>
          <div style={{ fontSize: "0.78rem", marginBottom: 6 }}>
            표 크기: {shape.rowHeights.length}행 × {shape.columnWidths.length}열
          </div>
          <div className="v2-row" style={{ marginBottom: 8 }}>
            <button
              type="button"
              className="v2-btn"
              disabled={locked}
              onClick={() =>
                update({ rowHeights: [...shape.rowHeights, 44] }, "표 행 추가")
              }
            >
              + 행 추가
            </button>
            <button
              type="button"
              className="v2-btn"
              disabled={locked}
              onClick={() =>
                update({ columnWidths: [...shape.columnWidths, 120] }, "표 열 추가")
              }
            >
              + 열 추가
            </button>
          </div>
        </div>
      ) : null}

      {shape.type === "interactiveWidget" ? (
        <InteractiveWidgetInspector
          shape={shape}
          onChangeWidget={(nextWidget) => update({ widget: nextWidget }, "인터랙티브 교구 설정 수정")}
        />
      ) : null}

      {"fill" in shape || "stroke" in shape ? (
        <>
          <div className="v2-section-title">스타일</div>
          <div className="v2-grid-2">
            {"fill" in shape ? (
              <label className="v2-field">
                <span className="v2-field-label">채우기 색</span>
                <input
                  type="text"
                  className="v2-input"
                  disabled={locked}
                  value={shape.fill ?? ""}
                  onChange={(e) => update({ fill: e.target.value } as Partial<EditorShape>, "채우기 색 변경")}
                />
              </label>
            ) : null}
            {"stroke" in shape ? (
              <label className="v2-field">
                <span className="v2-field-label">선 색</span>
                <input
                  type="text"
                  className="v2-input"
                  disabled={locked}
                  value={shape.stroke ?? ""}
                  onChange={(e) => update({ stroke: e.target.value } as Partial<EditorShape>, "선 색 변경")}
                />
              </label>
            ) : null}
          </div>
        </>
      ) : null}

      <div className="v2-section-title">레이어 순서</div>
      <div className="v2-row" style={{ flexWrap: "wrap" }}>
        <button type="button" className="v2-btn" onClick={() => reorder("front", "맨 앞으로")}>
          맨 앞
        </button>
        <button type="button" className="v2-btn" onClick={() => reorder("forward", "앞으로")}>
          앞으로
        </button>
        <button type="button" className="v2-btn" onClick={() => reorder("backward", "뒤로")}>
          뒤로
        </button>
        <button type="button" className="v2-btn" onClick={() => reorder("back", "맨 뒤로")}>
          맨 뒤
        </button>
      </div>
    </div>
  );
}
