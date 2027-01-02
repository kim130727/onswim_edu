import { useEffect, useState } from "react";
import {
  AnswerPanelBlocks,
  collectClaimedFieldIndices,
  InlineMathText,
  MathSymbolBar,
  PanelChoiceGroup,
  defaultGeometry2DProps,
  defaultGraph2DProps,
  defaultProtractorProps,
  defaultSolid3DProps,
  defaultVoxel3DProps,
  type AnswerPanelBlock,
  type AnswerPanelColumns,
  type InteractiveWidgetKind,
  type InteractiveWidgetSpec,
} from "@modu/student-renderer";
import { useUi } from "../editorLanguage";
import type { AnswerReviewSettings } from "./answerReview";
import type { EditorShape } from "../types/editorShape";
import { RichMathTextEditor } from "./RichMathTextEditor";
import "./answer-area-editor.css";

const WIDGET_KIND_OPTIONS: Array<{ kind: InteractiveWidgetKind; label: string }> = [
  { kind: "graph_2d", label: "그래프" },
  { kind: "protractor_2d", label: "각도기" },
  { kind: "geometry_2d", label: "2D 기하" },
  { kind: "voxel_3d", label: "쌓기나무" },
  { kind: "solid_3d", label: "입체도형" },
];

const BLOCK_TYPE_LABELS: Record<AnswerPanelBlock["type"], string> = {
  math_box: "수식 박스",
  text: "텍스트",
  table: "표",
  vertical_arithmetic: "세로셈",
  number_line: "수직선",
  fraction_bar: "분수 막대",
  math_flow: "연산 흐름도",
  number_bond: "원형 규칙",
  widget: "수학교구",
};

function createDefaultWidget(kind: InteractiveWidgetKind): InteractiveWidgetSpec {
  const propsByKind: Record<InteractiveWidgetKind, () => Record<string, unknown>> = {
    graph_2d: () => defaultGraph2DProps() as unknown as Record<string, unknown>,
    protractor_2d: () => defaultProtractorProps() as unknown as Record<string, unknown>,
    geometry_2d: () => defaultGeometry2DProps() as unknown as Record<string, unknown>,
    voxel_3d: () => defaultVoxel3DProps() as unknown as Record<string, unknown>,
    solid_3d: () => defaultSolid3DProps() as unknown as Record<string, unknown>,
  };
  return {
    kind,
    version: 1,
    mode: "sandbox",
    props: propsByKind[kind](),
  };
}

function createBlock(type: AnswerPanelBlock["type"], widgetKind: InteractiveWidgetKind = "graph_2d"): AnswerPanelBlock {
  const id = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case "math_box":
      return { id, type: "math_box", text: "9\\frac{3}{4} ÷ 3", align: "center", tone: "mint" };
    case "text":
      return { id, type: "text", text: "조건이나 설명을 입력하세요.", align: "left" };
    case "table":
      return {
        id,
        type: "table",
        caption: "",
        headers: ["항목", "값"],
        rows: [
          ["가", "1"],
          ["나", "2"],
        ],
      };
    case "vertical_arithmetic":
      return { id, type: "vertical_arithmetic", operator: "+", top: "245", bottom: "138", result: "", showResult: false };
    case "number_line":
      return { id, type: "number_line", min: 0, max: 10, step: 1, highlights: [3, 7], label: "" };
    case "fraction_bar":
      return { id, type: "fraction_bar", denominator: 4, numerator: 3, label: "", color: "#86efac" };
    case "math_flow":
      return {
        id,
        type: "math_flow",
        start: { value: "156", shape: "pill" },
        steps: [
          { operator: "+278", target: { fieldIndex: 0, answer: "434", maxLength: 4, shape: "pill" } },
          { operator: "+697", target: { fieldIndex: 1, answer: "1131", maxLength: 5, shape: "pill" } },
        ],
      };
    case "number_bond":
      return {
        id,
        type: "number_bond",
        cards: [
          {
            label: "<보기>",
            isExample: true,
            left: { value: "259" },
            right: { value: "287" },
            bottom: { value: "546" },
          },
          {
            left: { value: "236" },
            right: { value: "465" },
            bottom: { fieldIndex: 0, answer: "701", maxLength: 4 },
          },
        ],
      };
    case "widget":
      return { id, type: "widget", widget: createDefaultWidget(widgetKind), height: 260 };
  }
}

/**
 * Right-inspector [정답] tab section for editing structured math/aid blocks
 * and row/column layout — fused with AnswerReviewPanel without duplication.
 */
export function AnswerBlocksInspector({
  settings,
  onChange,
  onOpenVerticalArithModal,
}: {
  settings: AnswerReviewSettings;
  onChange: (next: AnswerReviewSettings) => void;
  onOpenVerticalArithModal?: () => void;
}) {
  const ui = useUi();
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [widgetPickOpen, setWidgetPickOpen] = useState(false);

  const blocks = settings.panel_blocks ?? [];
  const columns: AnswerPanelColumns = settings.panel_layout?.columns ?? "auto";

  const update = (patch: Partial<AnswerReviewSettings>) => onChange({ ...settings, ...patch });

  const setBlocks = (nextBlocks: AnswerPanelBlock[]) => {
    update({ panel_blocks: nextBlocks.length ? nextBlocks : undefined });
  };

  const addBlock = (type: AnswerPanelBlock["type"], widgetKind?: InteractiveWidgetKind) => {
    const block = createBlock(type, widgetKind);
    setBlocks([...blocks, block]);
    setEditingBlockId(block.id);
    setWidgetPickOpen(false);
  };

  const updateBlock = (id: string, updater: (block: AnswerPanelBlock) => AnswerPanelBlock) => {
    setBlocks(blocks.map((b) => (b.id === id ? updater(b) : b)));
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setBlocks(next);
  };

  const removeBlock = (id: string) => {
    setBlocks(blocks.filter((b) => b.id !== id));
    if (editingBlockId === id) setEditingBlockId(null);
  };

  return (
    <div className="answer-blocks-inspector" data-testid="answer-blocks-inspector">
      <div className="answer-blocks-inspector-head">
        <strong>{ui("수식 · 교구 블록 및 열 배치")}</strong>
        {(settings.mode === "choice" || settings.mode === "panel_input") && (
          <select
            className="answer-area-select"
            aria-label={ui("열 배치")}
            value={String(columns)}
            onChange={(e) => {
              const v = e.target.value;
              update({
                panel_layout: v === "auto" ? undefined : { columns: Number(v) as 1 | 2 | 3 | 4 | 5 },
              });
            }}
          >
            <option value="auto">{ui("열: 자동")}</option>
            <option value="1">{ui("1열")}</option>
            <option value="2">{ui("2열")}</option>
            <option value="3">{ui("3열")}</option>
            <option value="4">{ui("4열")}</option>
            <option value="5">{ui("5열")}</option>
          </select>
        )}
      </div>

      <div className="answer-area-block-toolbar">
        <button type="button" className="answer-area-btn" onClick={() => addBlock("math_box")}>
          + {ui("수식 박스")}
        </button>
        <button type="button" className="answer-area-btn" onClick={() => addBlock("text")}>
          + {ui("텍스트")}
        </button>
        <button type="button" className="answer-area-btn" onClick={() => addBlock("table")}>
          + {ui("표")}
        </button>
        <button
          type="button"
          className="answer-area-btn"
          onClick={() => (onOpenVerticalArithModal ? onOpenVerticalArithModal() : addBlock("vertical_arithmetic"))}
        >
          + {ui("덧셈·뺄셈 교구")}
        </button>
        <button type="button" className="answer-area-btn" onClick={() => addBlock("number_line")}>
          + {ui("수직선")}
        </button>
        <button type="button" className="answer-area-btn" onClick={() => addBlock("fraction_bar")}>
          + {ui("분수 막대")}
        </button>
        <button type="button" className="answer-area-btn" onClick={() => addBlock("math_flow")}>
          + {ui("연산 흐름도")}
        </button>
        <button type="button" className="answer-area-btn" onClick={() => addBlock("number_bond")}>
          + {ui("원형 규칙")}
        </button>
        <button
          type="button"
          className={`answer-area-btn${widgetPickOpen ? " is-active" : ""}`}
          onClick={() => setWidgetPickOpen((open) => !open)}
        >
          + {ui("수학교구")} ▾
        </button>
        {widgetPickOpen &&
          WIDGET_KIND_OPTIONS.map((opt) => (
            <button
              key={opt.kind}
              type="button"
              className="answer-area-btn is-active"
              onClick={() => addBlock("widget", opt.kind)}
            >
              {opt.label}
            </button>
          ))}
      </div>

      {blocks.length > 0 && (
        <div className="answer-area-blocks-list">
          {blocks.map((block, index) => {
            const isEditing = editingBlockId === block.id;
            return (
              <div
                key={block.id}
                className={`answer-area-block-item${isEditing ? " is-editing" : ""}`}
              >
                <div className="answer-area-block-bar">
                  <span>{BLOCK_TYPE_LABELS[block.type]}</span>
                  <div className="answer-area-block-actions">
                    <button
                      type="button"
                      className={`answer-area-btn${isEditing ? " is-active" : ""}`}
                      onClick={() => setEditingBlockId(isEditing ? null : block.id)}
                    >
                      {isEditing ? ui("완료") : ui("편집")}
                    </button>
                    <button
                      type="button"
                      className="answer-area-btn"
                      disabled={index === 0}
                      title={ui("위로 이동")}
                      onClick={() => moveBlock(index, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="answer-area-btn"
                      disabled={index === blocks.length - 1}
                      title={ui("아래로 이동")}
                      onClick={() => moveBlock(index, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="answer-area-btn is-danger"
                      title={ui("블록 삭제")}
                      onClick={() => removeBlock(block.id)}
                    >
                      ×
                    </button>
                  </div>
                </div>

                <div
                  className="answer-area-block-preview"
                  onDoubleClick={() => setEditingBlockId(block.id)}
                >
                  <AnswerPanelBlocks blocks={[block]} interactive={false} />
                </div>

                {isEditing && (
                  <div className="answer-area-block-form">
                    {block.type === "math_box" && (
                      <>
                        <div className="answer-area-form-row">
                          <label>
                            {ui("제목")}
                            <input
                              className="answer-area-input"
                              style={{ width: 110 }}
                              value={block.title ?? ""}
                              placeholder={ui("선택")}
                              onChange={(e) =>
                                updateBlock(block.id, (b) =>
                                  b.type === "math_box" ? { ...b, title: e.target.value } : b,
                                )
                              }
                            />
                          </label>
                          <label>
                            {ui("색상")}
                            <select
                              className="answer-area-select"
                              value={block.tone ?? "mint"}
                              onChange={(e) =>
                                updateBlock(block.id, (b) =>
                                  b.type === "math_box"
                                    ? { ...b, tone: e.target.value as "neutral" | "mint" | "sky" | "amber" }
                                    : b,
                                )
                              }
                            >
                              <option value="mint">{ui("연두")}</option>
                              <option value="sky">{ui("하늘")}</option>
                              <option value="amber">{ui("노랑")}</option>
                              <option value="neutral">{ui("기본")}</option>
                            </select>
                          </label>
                          <label>
                            {ui("정렬")}
                            <select
                              className="answer-area-select"
                              value={block.align ?? "center"}
                              onChange={(e) =>
                                updateBlock(block.id, (b) =>
                                  b.type === "math_box"
                                    ? { ...b, align: e.target.value as "left" | "center" }
                                    : b,
                                )
                              }
                            >
                              <option value="center">{ui("가운데")}</option>
                              <option value="left">{ui("왼쪽")}</option>
                            </select>
                          </label>
                        </div>
                        <textarea
                          className="answer-area-textarea"
                          value={block.text}
                          placeholder={ui("수식 또는 텍스트 (예: 9\\frac{3}{4} ÷ 3)")}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.type === "math_box" ? { ...b, text: e.target.value } : b,
                            )
                          }
                        />
                        <MathSymbolBar
                          onInsert={(sym) =>
                            updateBlock(block.id, (b) =>
                              b.type === "math_box" ? { ...b, text: `${b.text}${sym}` } : b,
                            )
                          }
                        />
                      </>
                    )}

                    {block.type === "text" && (
                      <>
                        <div className="answer-area-form-row">
                          <label>
                            {ui("정렬")}
                            <select
                              className="answer-area-select"
                              value={block.align ?? "left"}
                              onChange={(e) =>
                                updateBlock(block.id, (b) =>
                                  b.type === "text"
                                    ? { ...b, align: e.target.value as "left" | "center" }
                                    : b,
                                )
                              }
                            >
                              <option value="left">{ui("왼쪽")}</option>
                              <option value="center">{ui("가운데")}</option>
                            </select>
                          </label>
                        </div>
                        <textarea
                          className="answer-area-textarea"
                          value={block.text}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.type === "text" ? { ...b, text: e.target.value } : b,
                            )
                          }
                        />
                        <MathSymbolBar
                          onInsert={(sym) =>
                            updateBlock(block.id, (b) =>
                              b.type === "text" ? { ...b, text: `${b.text}${sym}` } : b,
                            )
                          }
                        />
                      </>
                    )}

                    {block.type === "table" && (
                      <>
                        <div className="answer-area-form-row">
                          <input
                            className="answer-area-input"
                            style={{ flex: 1, minWidth: 90 }}
                            placeholder={ui("표 제목 (선택)")}
                            value={block.caption ?? ""}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "table" ? { ...b, caption: e.target.value } : b,
                              )
                            }
                          />
                          <button
                            type="button"
                            className="answer-area-btn"
                            onClick={() =>
                              updateBlock(block.id, (b) => {
                                if (b.type !== "table") return b;
                                const cols = b.headers?.length || b.rows[0]?.length || 2;
                                return { ...b, rows: [...b.rows, Array(cols).fill("")] };
                              })
                            }
                          >
                            +{ui("행")}
                          </button>
                          <button
                            type="button"
                            className="answer-area-btn"
                            disabled={block.rows.length <= 1}
                            onClick={() =>
                              updateBlock(block.id, (b) =>
                                b.type === "table" && b.rows.length > 1
                                  ? { ...b, rows: b.rows.slice(0, -1) }
                                  : b,
                              )
                            }
                          >
                            -{ui("행")}
                          </button>
                          <button
                            type="button"
                            className="answer-area-btn"
                            onClick={() =>
                              updateBlock(block.id, (b) =>
                                b.type === "table"
                                  ? {
                                      ...b,
                                      headers: b.headers ? [...b.headers, `열 ${b.headers.length + 1}`] : undefined,
                                      rows: b.rows.map((r) => [...r, ""]),
                                    }
                                  : b,
                              )
                            }
                          >
                            +{ui("열")}
                          </button>
                          <button
                            type="button"
                            className="answer-area-btn"
                            disabled={(block.headers?.length ?? block.rows[0]?.length ?? 1) <= 1}
                            onClick={() =>
                              updateBlock(block.id, (b) =>
                                b.type === "table"
                                  ? {
                                      ...b,
                                      headers: b.headers && b.headers.length > 1 ? b.headers.slice(0, -1) : b.headers,
                                      rows: b.rows.map((r) => (r.length > 1 ? r.slice(0, -1) : r)),
                                    }
                                  : b,
                              )
                            }
                          >
                            -{ui("열")}
                          </button>
                        </div>
                        <table className="answer-area-table-editor">
                          {block.headers && (
                            <thead>
                              <tr>
                                {block.headers.map((h, cIdx) => (
                                  <th key={cIdx}>
                                    <input
                                      value={h}
                                      onChange={(e) =>
                                        updateBlock(block.id, (b) =>
                                          b.type === "table" && b.headers
                                            ? {
                                                ...b,
                                                headers: b.headers.map((v, i) => (i === cIdx ? e.target.value : v)),
                                              }
                                            : b,
                                        )
                                      }
                                    />
                                  </th>
                                ))}
                              </tr>
                            </thead>
                          )}
                          <tbody>
                            {block.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx}>
                                    <input
                                      value={cell}
                                      onChange={(e) =>
                                        updateBlock(block.id, (b) =>
                                          b.type === "table"
                                            ? {
                                                ...b,
                                                rows: b.rows.map((r, ri) =>
                                                  ri === rIdx
                                                    ? r.map((v, ci) => (ci === cIdx ? e.target.value : v))
                                                    : r,
                                                ),
                                              }
                                            : b,
                                        )
                                      }
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </>
                    )}

                    {block.type === "vertical_arithmetic" && (
                      <div className="answer-area-form-row">
                        <select
                          className="answer-area-select"
                          value={block.operator}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.type === "vertical_arithmetic"
                                ? { ...b, operator: e.target.value as "+" | "-" | "×" }
                                : b,
                            )
                          }
                        >
                          <option value="+">+</option>
                          <option value="-">-</option>
                          <option value="×">×</option>
                        </select>
                        <input
                          className="answer-area-input"
                          style={{ width: 72 }}
                          placeholder={ui("윗수")}
                          value={block.top}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.type === "vertical_arithmetic" ? { ...b, top: e.target.value } : b,
                            )
                          }
                        />
                        <input
                          className="answer-area-input"
                          style={{ width: 72 }}
                          placeholder={ui("아랫수")}
                          value={block.bottom}
                          onChange={(e) =>
                            updateBlock(block.id, (b) =>
                              b.type === "vertical_arithmetic" ? { ...b, bottom: e.target.value } : b,
                            )
                          }
                        />
                        <label>
                          <input
                            type="checkbox"
                            checked={Boolean(block.showResult)}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "vertical_arithmetic" ? { ...b, showResult: e.target.checked } : b,
                              )
                            }
                          />
                          {ui("결과")}
                        </label>
                        {block.showResult && (
                          <input
                            className="answer-area-input"
                            style={{ width: 72 }}
                            value={block.result ?? ""}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "vertical_arithmetic" ? { ...b, result: e.target.value } : b,
                              )
                            }
                          />
                        )}
                      </div>
                    )}

                    {block.type === "number_line" && (
                      <div className="answer-area-form-row">
                        <label>
                          {ui("시작")}
                          <input
                            type="number"
                            className="answer-area-input"
                            style={{ width: 58 }}
                            value={block.min}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "number_line" ? { ...b, min: Number(e.target.value) } : b,
                              )
                            }
                          />
                        </label>
                        <label>
                          {ui("끝")}
                          <input
                            type="number"
                            className="answer-area-input"
                            style={{ width: 58 }}
                            value={block.max}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "number_line" ? { ...b, max: Number(e.target.value) } : b,
                              )
                            }
                          />
                        </label>
                        <label>
                          {ui("간격")}
                          <input
                            type="number"
                            step="any"
                            className="answer-area-input"
                            style={{ width: 58 }}
                            value={block.step}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "number_line" ? { ...b, step: Number(e.target.value) || 1 } : b,
                              )
                            }
                          />
                        </label>
                        <label>
                          {ui("강조")}
                          <input
                            className="answer-area-input"
                            style={{ width: 92 }}
                            placeholder="3, 7"
                            value={(block.highlights ?? []).join(", ")}
                            onChange={(e) => {
                              const nums = e.target.value
                                .split(",")
                                .map((s) => Number(s.trim()))
                                .filter((n) => Number.isFinite(n));
                              updateBlock(block.id, (b) =>
                                b.type === "number_line" ? { ...b, highlights: nums } : b,
                              );
                            }}
                          />
                        </label>
                      </div>
                    )}

                    {block.type === "fraction_bar" && (
                      <div className="answer-area-form-row">
                        <label>
                          {ui("분자")}
                          <input
                            type="number"
                            min={0}
                            max={block.denominator}
                            className="answer-area-input"
                            style={{ width: 58 }}
                            value={block.numerator}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "fraction_bar" ? { ...b, numerator: Number(e.target.value) } : b,
                              )
                            }
                          />
                        </label>
                        <label>
                          {ui("분모")}
                          <input
                            type="number"
                            min={1}
                            max={24}
                            className="answer-area-input"
                            style={{ width: 58 }}
                            value={block.denominator}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "fraction_bar"
                                  ? { ...b, denominator: Math.max(1, Number(e.target.value) || 1) }
                                  : b,
                              )
                            }
                          />
                        </label>
                      </div>
                    )}

                    {block.type === "widget" && (
                      <div className="answer-area-form-row">
                        <label>
                          {ui("교구")}
                          <select
                            className="answer-area-select"
                            value={block.widget.kind}
                            onChange={(e) => {
                              const nextKind = e.target.value as InteractiveWidgetKind;
                              updateBlock(block.id, (b) =>
                                b.type === "widget" ? { ...b, widget: createDefaultWidget(nextKind) } : b,
                              );
                            }}
                          >
                            {WIDGET_KIND_OPTIONS.map((opt) => (
                              <option key={opt.kind} value={opt.kind}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          {ui("높이")}
                          <input
                            type="number"
                            min={180}
                            max={480}
                            step={20}
                            className="answer-area-input"
                            style={{ width: 68 }}
                            value={block.height ?? 260}
                            onChange={(e) =>
                              updateBlock(block.id, (b) =>
                                b.type === "widget"
                                  ? { ...b, height: Math.max(180, Math.min(480, Number(e.target.value) || 260)) }
                                  : b,
                              )
                            }
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Center-stage Answer Workspace:
 * Lets authors edit answer prompts (inline, same UX as problem prompt) and
 * structured math/aid blocks in the wide center stage, while keeping response mode
 * and answer key inputs in the right inspector panel.
 */
export function AnswerAreaWorkspace({
  settings,
  onChange,
  problemPromptShapes = [],
  answerPromptShapes = [],
  autoEditShapeId = null,
  onAutoEditHandled,
  onAddAnswerPrompt,
  onUpdateShape,
  onDeleteShapeById,
  onShowCanvas,
  onSwitchToProblem,
  onOpenVerticalArithModal,
}: {
  settings: AnswerReviewSettings;
  onChange: (next: AnswerReviewSettings) => void;
  problemPromptShapes?: EditorShape[];
  answerPromptShapes?: EditorShape[];
  autoEditShapeId?: string | null;
  onAutoEditHandled?: () => void;
  onAddAnswerPrompt?: () => void;
  onUpdateShape?: (shape: EditorShape) => void;
  onDeleteShapeById?: (id: string) => void;
  onShowCanvas?: () => void;
  onSwitchToProblem?: () => void;
  onOpenVerticalArithModal?: () => void;
}) {
  const ui = useUi();
  const [editingPromptId, setEditingPromptId] = useState<string | null>(null);
  const [editingPromptText, setEditingPromptText] = useState("");
  const [problemRefExpanded, setProblemRefExpanded] = useState(false);

  useEffect(() => {
    if (!autoEditShapeId) return;
    const target = answerPromptShapes.find((s) => s.id === autoEditShapeId);
    if (target && target.type === "text") {
      setEditingPromptId(target.id);
      setEditingPromptText(target.text);
      onAutoEditHandled?.();
    }
  }, [autoEditShapeId, answerPromptShapes, onAutoEditHandled]);

  const blocks = settings.panel_blocks ?? [];
  const columns = settings.panel_layout?.columns;
  const showCanvas = settings.show_canvas !== false;

  const problemPromptText = problemPromptShapes
    .filter((shape): shape is Extract<EditorShape, { type: "text" }> => shape.type === "text")
    .map((shape) => shape.text.trim())
    .filter(Boolean)
    .join(" ");

  const choiceOptions =
    settings.mode === "ox"
      ? [
          { label: "O", value: "O" },
          { label: "X", value: "X" },
        ]
      : settings.choices.map((c, idx) => ({
          label: c.label && !c.text.startsWith(c.label) ? `${c.label} ${c.text}` : c.text || `${idx + 1}`,
          value: c.id,
        }));

  const selectedValues =
    settings.mode === "ox"
      ? settings.answers.map((a) => a.value.toUpperCase())
      : settings.choices.filter((c) => c.correct).map((c) => c.id);

  const colsClass = typeof columns === "number" ? `is-cols-${columns}` : "";
  const claimedFieldIndices = collectClaimedFieldIndices(blocks);
  const visiblePanelInputs = (settings.answers.length ? settings.answers : [{ value: "", label: "", unit: "" }])
    .map((ans, idx) => ({ ans, idx }))
    .filter(({ idx }) => !claimedFieldIndices.has(idx));

  const textAnswerPrompts = answerPromptShapes.filter(
    (shape): shape is Extract<EditorShape, { type: "text" }> => shape.type === "text",
  );

  return (
    <div
      className="answer-area-workspace"
      role="region"
      aria-label={ui("정답 지문 및 영역 편집")}
      data-testid="answer-area-workspace"
    >
      <div className="answer-area-workspace-inner">
        {problemPromptText ? (
          <div className={`answer-workspace-problem-ref${problemRefExpanded ? " is-expanded" : ""}`}>
            <button
              type="button"
              className="answer-workspace-problem-ref-toggle"
              aria-expanded={problemRefExpanded}
              onClick={() => setProblemRefExpanded((prev) => !prev)}
            >
              <span className="answer-workspace-ref-badge">{ui("문제 지문 참고")}</span>
              <span className="answer-workspace-ref-text">
                <InlineMathText text={problemPromptText} />
              </span>
              <span className="answer-workspace-ref-chevron" aria-hidden="true">
                {problemRefExpanded ? "▲" : "▼"}
              </span>
            </button>
          </div>
        ) : null}

        {!showCanvas ? (
          <div className="answer-area-live-banner">
            <span>{ui("캔버스 숨김 상태입니다. 학생 화면에는 이 정답 영역만 표시됩니다.")}</span>
            <div className="answer-area-block-actions">
              {onShowCanvas ? (
                <button type="button" className="answer-area-btn" onClick={onShowCanvas}>
                  {ui("캔버스 다시 표시")}
                </button>
              ) : null}
              {onSwitchToProblem ? (
                <button type="button" className="answer-area-btn" onClick={onSwitchToProblem}>
                  {ui("문제 · 캔버스 보기")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <section
          className="answer-area-live-card"
          aria-label={ui("학생 화면 정답 영역 미리보기")}
          data-testid="answer-area-student-preview"
        >
          <div className="answer-area-preview-caption">
            <strong>{ui("학생 화면 미리보기")}</strong>
            <span>{ui("아래에서 정답 지문·교구 블록을 편집하거나 오른쪽에서 답을 입력하면 바로 반영됩니다.")}</span>
          </div>

          {textAnswerPrompts.length > 0 ? (
            <div className="answer-area-live-prompts">
              {textAnswerPrompts.map((shape) => (
                <p key={shape.id} className="answer-area-live-prompt-line">
                  <InlineMathText text={shape.text} />
                </p>
              ))}
            </div>
          ) : null}

          {blocks.length > 0 && <AnswerPanelBlocks blocks={blocks} interactive={true} />}

          {(settings.mode === "choice" || settings.mode === "ox") && choiceOptions.length > 0 && (
            <PanelChoiceGroup
              choices={choiceOptions}
              fieldIndex={0}
              multi={selectedValues.length > 1}
              selectedValues={selectedValues}
              enabled={false}
              columns={columns}
              onSelect={() => {}}
            />
          )}

          {settings.mode === "panel_input" && visiblePanelInputs.length > 0 && (
            <div className={`answer-area-live-inputs ${colsClass}`}>
              {visiblePanelInputs.map(({ ans, idx }) => (
                <div key={idx} className="answer-area-live-input-item">
                  {ans.label ? (
                    <span style={{ fontSize: 14, fontWeight: 600 }}>
                      <InlineMathText text={ans.label} />
                    </span>
                  ) : null}
                  <div className="answer-area-live-input-box">
                    <span>{ans.value || ui("답 입력")}</span>
                    {ans.unit ? <InlineMathText text={ans.unit} /> : null}
                  </div>
                </div>
              ))}
            </div>
          )}

          {(settings.mode === "canvas_slots" || settings.mode === "canvas_select") &&
            blocks.length === 0 &&
            textAnswerPrompts.length === 0 && (
              <p className="answer-area-live-empty-note">
                {ui("이 문항은 문제 캔버스 위에서 직접 응답하는 방식입니다. 필요한 경우 아래에서 정답 지문이나 수식·교구 블록을 추가할 수 있습니다.")}
              </p>
            )}
        </section>

        <section className="answer-prompt-editor-card" aria-label={ui("정답 지문")}>
          <div className="answer-prompt-editor-head">
            <div className="answer-prompt-editor-title">
              <span className="presentation-role-badge is-answer-role">{ui("정답 지문")}</span>
              <small>{ui("클릭하면 문제 지문처럼 이 자리에서 바로 수정할 수 있습니다.")}</small>
            </div>
            {onAddAnswerPrompt ? (
              <button
                type="button"
                className="answer-area-btn is-active"
                data-testid="add-answer-prompt-btn"
                onClick={onAddAnswerPrompt}
              >
                {ui("+ 정답 지문 추가")}
              </button>
            ) : null}
          </div>

          {textAnswerPrompts.length > 0 ? (
            <div className="answer-prompt-editor-list">
              {textAnswerPrompts.map((shape) => {
                const isEditing = editingPromptId === shape.id;
                if (isEditing) {
                  const commit = () => {
                    const nextText = editingPromptText.trim() ? editingPromptText : shape.text;
                    if (nextText !== shape.text || shape.semanticRole !== "answer_prompt") {
                      onUpdateShape?.({
                        ...shape,
                        text: nextText,
                        semanticRole: "answer_prompt",
                        semanticRoleSource: "explicit",
                      });
                    }
                    setEditingPromptId(null);
                  };
                  return (
                    <div className="presentation-prompt-row" key={shape.id}>
                      <div className="presentation-prompt-item answer-prompt-item is-editing">
                        <span className="presentation-role-badge is-answer-role">{ui("정답 지문")}</span>
                        <div className="presentation-prompt-rich-wrap">
                          <RichMathTextEditor
                            value={editingPromptText}
                            onChange={setEditingPromptText}
                            singleLine
                            autoFocus
                            placeholder={ui("정답 지문을 입력하세요")}
                            onCommit={commit}
                            onCancel={() => setEditingPromptId(null)}
                          />
                        </div>
                      </div>
                      {onDeleteShapeById ? (
                        <button
                          type="button"
                          className="presentation-prompt-delete-btn"
                          title={ui("정답 지문 삭제")}
                          aria-label={ui("정답 지문 삭제")}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setEditingPromptId(null);
                            onDeleteShapeById(shape.id);
                          }}
                        >
                          {ui("삭제")}
                        </button>
                      ) : null}
                    </div>
                  );
                }

                return (
                  <div className="presentation-prompt-row" key={shape.id}>
                    <button
                      type="button"
                      className="presentation-prompt-item answer-prompt-item"
                      onClick={() => {
                        setEditingPromptId(shape.id);
                        setEditingPromptText(shape.text);
                      }}
                    >
                      <span className="presentation-role-badge is-answer-role">{ui("정답 지문")}</span>
                      <span>
                        <InlineMathText text={shape.text} />
                      </span>
                    </button>
                    {onDeleteShapeById ? (
                      <button
                        type="button"
                        className="presentation-prompt-delete-btn"
                        title={ui("정답 지문 삭제")}
                        aria-label={ui("정답 지문 삭제")}
                        onClick={() => onDeleteShapeById(shape.id)}
                      >
                        {ui("삭제")}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="answer-prompt-empty">
              <span>{ui("등록된 정답 지문이 없습니다. 학생에게 보여줄 안내 문구나 풀이 지문을 추가해 보세요.")}</span>
            </div>
          )}
        </section>

        <AnswerBlocksInspector
          settings={settings}
          onChange={onChange}
          onOpenVerticalArithModal={onOpenVerticalArithModal}
        />
      </div>
    </div>
  );
}

/**
 * Center-stage companion view (retained for backward compatibility).
 */
export function AnswerAreaLivePreview({
  settings,
  answerPromptShapes = [],
  onShowCanvas,
  onOpenAnswerInspector,
  onEditPresentationShape,
  onDeleteShapeById,
}: {
  settings: AnswerReviewSettings;
  answerPromptShapes?: EditorShape[];
  onShowCanvas?: () => void;
  onOpenAnswerInspector?: () => void;
  onEditPresentationShape?: (id: string) => void;
  onDeleteShapeById?: (id: string) => void;
}) {
  const ui = useUi();
  const blocks = settings.panel_blocks ?? [];
  const columns = settings.panel_layout?.columns;
  const showCanvas = settings.show_canvas !== false;

  if (showCanvas) {
    const choiceCount = settings.mode === "choice" ? settings.choices.length : 0;
    const answerCount =
      settings.mode === "panel_input" || settings.mode === "ox" ? settings.answers.length : 0;
    const hasMeta = blocks.length > 0 || choiceCount > 0 || answerCount > 0 || answerPromptShapes.length > 0;
    if (!hasMeta) return null;

    return (
      <div className="answer-area-compact-strip" role="region" aria-label={ui("정답 영역 요약")}>
        <div className="answer-area-compact-meta">
          <strong>{ui("정답 · 수식 영역")}</strong>
          {blocks.length > 0 && <span className="answer-area-badge">{ui("블록")} {blocks.length}</span>}
          {choiceCount > 0 && <span className="answer-area-badge">{ui("보기")} {choiceCount}</span>}
          {answerCount > 0 && <span className="answer-area-badge">{ui("답칸")} {answerCount}</span>}
          {typeof columns === "number" && <span className="answer-area-badge">{columns}{ui("열")}</span>}
          {answerPromptShapes.map((shape) => (
            <span key={shape.id} className="answer-area-badge">
              <button
                type="button"
                style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, font: "inherit" }}
                onClick={() => onEditPresentationShape?.(shape.id)}
              >
                {shape.type === "text" ? shape.text.slice(0, 24) : ""}
              </button>
              {onDeleteShapeById && (
                <button
                  type="button"
                  style={{ border: "none", background: "transparent", cursor: "pointer", marginLeft: 4, color: "#dc2626" }}
                  aria-label={ui("정답 안내 지문 삭제")}
                  onClick={() => onDeleteShapeById(shape.id)}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
        {onOpenAnswerInspector && (
          <button type="button" className="answer-area-btn" onClick={onOpenAnswerInspector}>
            {ui("우측 정답 탭에서 편집")}
          </button>
        )}
      </div>
    );
  }

  // Canvas is hidden: render full live WYSIWYG preview of blocks + choices/inputs
  const choiceOptions =
    settings.mode === "ox"
      ? [
          { label: "O", value: "O" },
          { label: "X", value: "X" },
        ]
      : settings.choices.map((c, idx) => ({
          label: c.label && !c.text.startsWith(c.label) ? `${c.label} ${c.text}` : c.text || `${idx + 1}`,
          value: c.id,
        }));

  const selectedValues =
    settings.mode === "ox"
      ? settings.answers.map((a) => a.value.toUpperCase())
      : settings.choices.filter((c) => c.correct).map((c) => c.id);

  const colsClass = typeof columns === "number" ? `is-cols-${columns}` : "";

  return (
    <div className="answer-area-live-preview" role="region" aria-label={ui("정답 · 수식 영역 미리보기")}>
      <div className="answer-area-live-banner">
        <span>{ui("캔버스 숨김 · 학생 화면의 정답 · 수식 영역을 실시간으로 표시합니다.")}</span>
        <div className="answer-area-block-actions">
          {onShowCanvas && (
            <button type="button" className="answer-area-btn" onClick={onShowCanvas}>
              {ui("캔버스 다시 표시")}
            </button>
          )}
          {onOpenAnswerInspector && (
            <button type="button" className="answer-area-btn is-active" onClick={onOpenAnswerInspector}>
              {ui("우측 정답 탭에서 편집")}
            </button>
          )}
        </div>
      </div>

      <div className="answer-area-live-card">
        {blocks.length > 0 && <AnswerPanelBlocks blocks={blocks} interactive={true} />}

        {(settings.mode === "choice" || settings.mode === "ox") && choiceOptions.length > 0 && (
          <PanelChoiceGroup
            choices={choiceOptions}
            fieldIndex={0}
            multi={selectedValues.length > 1}
            selectedValues={selectedValues}
            enabled={false}
            columns={columns}
            onSelect={() => {}}
          />
        )}

        {settings.mode === "panel_input" && (
          <div className={`answer-area-live-inputs ${colsClass}`}>
            {(settings.answers.length ? settings.answers : [{ value: "", label: "", unit: "" }]).map(
              (ans, idx) => (
                <div key={idx} className="answer-area-live-input-item">
                  {ans.label ? (
                    <span style={{ fontSize: 14, fontWeight: 600 }}>
                      <InlineMathText text={ans.label} />
                    </span>
                  ) : null}
                  <div className="answer-area-live-input-box">
                    <span>{ans.value || ui("답 입력")}</span>
                    {ans.unit ? <InlineMathText text={ans.unit} /> : null}
                  </div>
                </div>
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
