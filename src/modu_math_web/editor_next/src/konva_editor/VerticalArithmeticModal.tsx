import React, { useMemo, useState } from "react";
import {
  buildVerticalArithmeticShapes,
  computeVerticalArithmeticMeta,
  type ArithmeticLayoutMode,
  type ArithmeticResultDisplay,
  type VerticalArithmeticConfig,
  type VerticalArithmeticOperator,
  type VerticalCarryMode,
} from "./verticalArithmetic";

interface VerticalArithmeticModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (config: VerticalArithmeticConfig, syncAnswers: boolean) => void;
  onInsertPanelBlock?: (config: VerticalArithmeticConfig, syncAnswers: boolean) => void;
}

const DEFAULT_CONFIG: VerticalArithmeticConfig = {
  operator: "+",
  mode: "vertical",
  topNumber: "326",
  bottomNumber: "297",
  carryMode: "auto",
  includeAnswerBlanks: true,
  resultDisplay: "blanks",
  customResult: "",
  symbolSet: "number",
  showGridLines: false,
  blankKeys: [],
  labelPrefix: "",
};

const OPERATOR_OPTIONS: Array<{ id: VerticalArithmeticOperator; label: string }> = [
  { id: "+", label: "+ 덧셈" },
  { id: "-", label: "− 뺄셈" },
];

const MODE_OPTIONS: Array<{ id: ArithmeticLayoutMode; label: string }> = [
  { id: "vertical", label: "세로셈" },
  { id: "horizontal", label: "가로셈" },
];

const CARRY_OPTIONS: Array<{ id: VerticalCarryMode; label: string }> = [
  { id: "auto", label: "자동 계산" },
  { id: "all", label: "윗자리 전체" },
  { id: "none", label: "없음" },
];

export const VerticalArithmeticModal: React.FC<VerticalArithmeticModalProps> = ({
  open,
  onClose,
  onInsert,
  onInsertPanelBlock,
}) => {
  const [config, setConfig] = useState<VerticalArithmeticConfig>(() => ({
    ...DEFAULT_CONFIG,
    blankKeys: [],
  }));
  const [syncAnswers, setSyncAnswers] = useState(true);

  const meta = useMemo(() => computeVerticalArithmeticMeta(config), [config]);

  const previewBuild = useMemo(
    () => buildVerticalArithmeticShapes(config, "preview_arith", 20, 18, 0),
    [config],
  );

  const toggleBlankKey = (key: string) => {
    setConfig((prev) => {
      const cur = new Set(prev.blankKeys ?? []);
      if (cur.has(key)) cur.delete(key);
      else cur.add(key);
      return { ...prev, blankKeys: Array.from(cur) };
    });
  };

  const placeName = (placeFromRight: number) =>
    ["일", "십", "백", "천", "만", "십만"][placeFromRight] ?? `${placeFromRight + 1}`;

  if (!open) return null;

  const isVertical = (config.mode ?? "vertical") === "vertical";
  const resultDisplay: ArithmeticResultDisplay = config.resultDisplay ?? "blanks";
  const opChar = config.operator === "-" ? "−" : "+";

  const vw = Math.max(220, (previewBuild?.width ?? 160) + 40);
  const vh = Math.max(150, (previewBuild?.height ?? 140) + 36);

  const resultOptions: Array<{ id: ArithmeticResultDisplay; label: string }> = [
    { id: "blanks", label: "빈칸 입력 (□)" },
    { id: "answer", label: `정답 (${meta.valid ? meta.resultNumber : "-"})` },
    { id: "symbols", label: "숫자 기호 (①②③)" },
    { id: "custom", label: "직접 입력" },
    ...(!isVertical ? [{ id: "none" as const, label: "식만 표시" }] : []),
  ];

  const blankRows: Array<{ prefix: string; title: string; digits: string[] }> = meta.valid
    ? [
        { prefix: "top", title: isVertical ? "윗수" : "첫째 수", digits: meta.topDigits },
        { prefix: "bot", title: isVertical ? "아랫수" : "둘째 수", digits: meta.bottomDigits },
        ...(resultDisplay === "answer"
          ? [{ prefix: "res", title: "결과", digits: meta.resultDigits }]
          : []),
      ]
    : [];

  const totalInteractiveBlanks = previewBuild?.answers.length ?? 0;

  return (
    <div
      className="avatar-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="덧셈·뺄셈 교구 추가"
      onClick={onClose}
    >
      <form
        className="avatar-modal-container mult-modal-container"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!meta.valid) return;
          const normalizedConfig: VerticalArithmeticConfig = {
            ...config,
            includeAnswerBlanks: resultDisplay === "blanks",
          };
          if (onInsertPanelBlock) {
            onInsertPanelBlock(normalizedConfig, syncAnswers);
          } else {
            onInsert(normalizedConfig, syncAnswers);
          }
          onClose();
        }}
      >
        <div className="avatar-modal-header">
          <div className="avatar-modal-title">
            <span className="avatar-brand-mark" aria-hidden="true">±</span>
            <span>덧셈 · 뺄셈 교구 만들기</span>
            <span className="avatar-modal-badge">세로셈 · 가로셈 · 받아올림 · 빈칸</span>
          </div>
          <button type="button" className="avatar-modal-close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="mult-modal-body">
          {/* Left: Universal Controls */}
          <div className="mult-controls-pane">
            {/* 1. Operator & Layout format */}
            <div className="mult-two-col">
              <div className="avatar-input-group">
                <label className="avatar-input-label">연산</label>
                <div className="avatar-segmented" style={{ gridTemplateColumns: "1fr 1fr" }} role="group" aria-label="연산 기호">
                  {OPERATOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={config.operator === opt.id}
                      className={`avatar-seg-btn ${config.operator === opt.id ? "active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, operator: opt.id }))}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="avatar-input-group">
                <label className="avatar-input-label">식 형식</label>
                <div className="avatar-segmented" style={{ gridTemplateColumns: "1fr 1fr" }} role="tablist">
                  {MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={(config.mode ?? "vertical") === opt.id}
                      className={`avatar-seg-btn ${(config.mode ?? "vertical") === opt.id ? "active" : ""}`}
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          mode: opt.id,
                          resultDisplay:
                            opt.id === "vertical" && prev.resultDisplay === "none"
                              ? "blanks"
                              : prev.resultDisplay,
                        }))
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 2. Operands */}
            <div className="mult-two-col">
              <div className="avatar-input-group">
                <label className="avatar-input-label">{isVertical ? "윗수" : "첫째 수"}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  value={config.topNumber}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      topNumber: e.target.value.replace(/[^0-9]/g, "").slice(0, 6),
                    }))
                  }
                  placeholder="예: 326"
                />
              </div>

              <div className="avatar-input-group">
                <label className="avatar-input-label">{isVertical ? "아랫수" : "둘째 수"}</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  value={config.bottomNumber}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      bottomNumber: e.target.value.replace(/[^0-9]/g, "").slice(0, 6),
                    }))
                  }
                  placeholder="예: 297"
                />
              </div>
            </div>

            {/* 3. Vertical Carry/Borrow & Grid Options */}
            {isVertical && (
              <div className="avatar-input-group">
                <label className="avatar-input-label">
                  {config.operator === "+" ? "받아올림 빈칸" : "받아내림 빈칸"}
                </label>
                <div className="avatar-segmented" style={{ gridTemplateColumns: "1fr 1fr 1fr" }} role="group">
                  {CARRY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={config.carryMode === opt.id}
                      className={`avatar-seg-btn ${config.carryMode === opt.id ? "active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, carryMode: opt.id }))}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <label className="avatar-checkbox-row" style={{ marginTop: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(config.showGridLines)}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showGridLines: e.target.checked }))
                    }
                  />
                  <span className="avatar-checkbox-label">자리값 세로선 표시</span>
                </label>
              </div>
            )}

            {/* 4. Result Display */}
            <div className="avatar-input-group">
              <label className="avatar-input-label">결과 표시 방식</label>
              <div className="avatar-filter-pills">
                {resultOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`avatar-pill-btn ${resultDisplay === opt.id ? "active" : ""}`}
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        resultDisplay: opt.id,
                        includeAnswerBlanks: opt.id === "blanks",
                      }))
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {resultDisplay === "symbols" && (
                <div className="avatar-segmented" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                  <button
                    type="button"
                    className={`avatar-seg-btn ${(config.symbolSet ?? "number") === "number" ? "active" : ""}`}
                    onClick={() => setConfig((prev) => ({ ...prev, symbolSet: "number" }))}
                  >
                    ① ② ③ ④
                  </button>
                  <button
                    type="button"
                    className={`avatar-seg-btn ${config.symbolSet === "blank" ? "active" : ""}`}
                    onClick={() => setConfig((prev) => ({ ...prev, symbolSet: "blank" }))}
                  >
                    □ □ □ □
                  </button>
                </div>
              )}

              {resultDisplay === "custom" && (
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  style={{ marginTop: 6 }}
                  value={config.customResult ?? ""}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      customResult: e.target.value.replace(/[^0-9]/g, "").slice(0, 7),
                    }))
                  }
                  placeholder="표시할 결과 숫자를 직접 입력해 주세요"
                />
              )}
            </div>

            {/* 5. Per-digit blanks */}
            {meta.valid && blankRows.length > 0 && (
              <div className="avatar-input-group">
                <div className="mult-blank-header">
                  <label className="avatar-input-label">자리별 빈칸(□) 지정 — 클릭하여 토글</label>
                  {(config.blankKeys?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      className="avatar-ghost-btn"
                      onClick={() => setConfig((prev) => ({ ...prev, blankKeys: [] }))}
                    >
                      빈칸 해제
                    </button>
                  )}
                </div>
                <div className="mult-blank-rows">
                  {blankRows.map((row) => (
                    <div key={row.prefix} className="mult-blank-row">
                      <span className="mult-blank-row-title">{row.title}</span>
                      <div className="mult-digit-chips">
                        {row.digits.map((d, idx) => {
                          const place = row.digits.length - 1 - idx;
                          const key = `${row.prefix}:${place}`;
                          const isBlank = (config.blankKeys ?? []).includes(key);
                          return (
                            <button
                              key={key}
                              type="button"
                              className={`mult-digit-chip ${isBlank ? "is-blank" : ""}`}
                              onClick={() => toggleBlankKey(key)}
                              title={`${row.title} ${placeName(place)}의 자리 (${d})`}
                            >
                              <span className="mult-digit-val">{isBlank ? "□" : d}</span>
                              <small>{placeName(place)}</small>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Optional Prefix & Auto-sync */}
            <div className="avatar-input-group">
              <label className="avatar-input-label">번호 표시 (선택)</label>
              <input
                type="text"
                className="avatar-text-input"
                value={config.labelPrefix ?? ""}
                onChange={(e) => setConfig((prev) => ({ ...prev, labelPrefix: e.target.value }))}
                placeholder="예: (1)"
                maxLength={8}
              />
            </div>

            {totalInteractiveBlanks > 0 && (
              <label className="avatar-checkbox-row">
                <input
                  type="checkbox"
                  checked={syncAnswers}
                  onChange={(e) => setSyncAnswers(e.target.checked)}
                />
                <span className="avatar-checkbox-label">생성한 빈칸을 정답 목록에 자동 동기화</span>
              </label>
            )}
          </div>

          {/* Right: Live SVG Preview */}
          <div className="avatar-stage-pane mult-preview-pane">
            <div className="mult-preview-card">
              {meta.valid && previewBuild ? (
                <svg
                  viewBox={`0 0 ${vw} ${vh}`}
                  className="mult-preview-svg"
                  aria-label="덧셈·뺄셈 식 미리보기"
                >
                  {previewBuild.shapes.map((shape) => {
                    if (shape.type === "line") {
                      const dx = shape.points[2] ?? 0;
                      const dy = shape.points[3] ?? 0;
                      return (
                        <line
                          key={shape.id}
                          x1={shape.x}
                          y1={shape.y}
                          x2={shape.x + dx}
                          y2={shape.y + dy}
                          stroke={shape.stroke}
                          strokeWidth={shape.strokeWidth}
                          strokeLinecap="round"
                        />
                      );
                    }
                    if (shape.type === "rect") {
                      return (
                        <rect
                          key={shape.id}
                          x={shape.x}
                          y={shape.y}
                          width={shape.width}
                          height={shape.height}
                          fill={shape.fill}
                          stroke={shape.stroke}
                          strokeWidth={shape.strokeWidth}
                          rx={shape.cornerRadius ?? 8}
                        />
                      );
                    }
                    if (shape.type === "text") {
                      const w = shape.width ?? 0;
                      const anchor =
                        shape.align === "center" ? "middle" : shape.align === "right" ? "end" : "start";
                      const tx =
                        shape.align === "center"
                          ? shape.x + w / 2
                          : shape.align === "right"
                            ? shape.x + w
                            : shape.x;
                      return (
                        <text
                          key={shape.id}
                          x={tx}
                          y={shape.y + shape.fontSize * 0.92}
                          textAnchor={anchor}
                          fontSize={shape.fontSize}
                          fontFamily={shape.fontFamily}
                          fill={shape.fill}
                        >
                          {shape.text}
                        </text>
                      );
                    }
                    return null;
                  })}
                </svg>
              ) : (
                <span className="mult-preview-error">{meta.error}</span>
              )}
            </div>
            {meta.valid && previewBuild && (
              <div className="mult-preview-summary">
                계산 결과:{" "}
                <strong>
                  {meta.topDigits.join("")} {opChar} {meta.bottomDigits.join("")} = {meta.resultNumber}
                </strong>
                {totalInteractiveBlanks > 0 && (
                  <span> · 빈칸 {totalInteractiveBlanks}개</span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="avatar-modal-footer">
          <div className="avatar-footer-hint">
            <div className="avatar-footer-sub">
              {onInsertPanelBlock
                ? "정답 영역에 삽입하면 앱 레이아웃 격자(DOM)로 자릿수·글자 크기가 자동 정렬되고 채점과 바로 연동됩니다."
                : "고정 자리값 격자의 네이티브 슬롯(TextSlot / LineSlot / RectSlot)으로 깔끔하게 삽입됩니다."}
            </div>
          </div>
          <div className="avatar-footer-actions">
            <button type="button" className="avatar-btn-cancel" onClick={onClose}>
              취소
            </button>
            {onInsertPanelBlock ? (
              <>
                <button
                  type="button"
                  className="avatar-btn-cancel"
                  disabled={!meta.valid}
                  onClick={() => {
                    if (!meta.valid) return;
                    onInsert(
                      {
                        ...config,
                        includeAnswerBlanks: resultDisplay === "blanks",
                      },
                      syncAnswers,
                    );
                    onClose();
                  }}
                >
                  캔버스에 삽입
                </button>
                <button type="submit" className="avatar-btn-insert" disabled={!meta.valid}>
                  정답 영역에 삽입
                </button>
              </>
            ) : (
              <button type="submit" className="avatar-btn-insert" disabled={!meta.valid}>
                캔버스에 삽입
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};
