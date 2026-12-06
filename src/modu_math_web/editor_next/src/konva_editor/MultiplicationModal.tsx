import React, { useMemo, useState } from "react";
import {
  MULTIPLICATION_HIGHLIGHT_COLORS,
  buildMultiplicationShapes,
  computeMultiplicationMeta,
  type MultiplicationConfig,
  type MultiplicationMode,
  type MultiplicationResultDisplay,
} from "./multiplicationTool";

interface MultiplicationModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (config: MultiplicationConfig, syncAnswers: boolean) => void;
}

const DEFAULT_CONFIG: MultiplicationConfig = {
  mode: "vertical",
  topNumber: "123",
  bottomNumber: "4",
  showPartialProducts: false,
  showGridLines: false,
  highlightRowIndex: null,
  highlightColor: MULTIPLICATION_HIGHLIGHT_COLORS[0].color,
  resultDisplay: "answer",
  customResult: "",
  symbolSet: "number",
  blankKeys: [],
  labelPrefix: "",
};

const MODE_OPTIONS: Array<{ id: MultiplicationMode; label: string }> = [
  { id: "vertical", label: "세로셈" },
  { id: "horizontal", label: "가로셈" },
];

export const MultiplicationModal: React.FC<MultiplicationModalProps> = ({
  open,
  onClose,
  onInsert,
}) => {
  const [config, setConfig] = useState<MultiplicationConfig>(() => ({
    ...DEFAULT_CONFIG,
    blankKeys: [],
  }));
  const [syncAnswers, setSyncAnswers] = useState(true);

  const meta = useMemo(() => computeMultiplicationMeta(config), [config]);

  const previewBuild = useMemo(() => {
    let seq = 0;
    return buildMultiplicationShapes(config, { x: 16, y: 16 }, (p) => `${p}_${++seq}`);
  }, [config]);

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

  const vw = Math.max(220, previewBuild.width + 32);
  const vh = Math.max(140, previewBuild.height + 32);
  const isVertical = config.mode === "vertical";

  const resultOptions: Array<{ id: MultiplicationResultDisplay; label: string }> = [
    { id: "answer", label: `정답 (${meta.valid ? meta.resultStr : "-"})` },
    { id: "blanks", label: "빈칸 입력 (□)" },
    { id: "symbols", label: "숫자 기호 (①②③)" },
    { id: "custom", label: "직접 입력" },
    ...(!isVertical ? [{ id: "none" as const, label: "식만 표시" }] : []),
  ];

  const blankRows: Array<{ prefix: string; title: string; digits: string }> = meta.valid
    ? [
        { prefix: "top", title: isVertical ? "윗수" : "첫째 수", digits: meta.topStr },
        { prefix: "bot", title: isVertical ? "아랫수" : "둘째 수", digits: meta.bottomStr },
        ...(isVertical && config.showPartialProducts
          ? meta.partialRows.map((row, idx) => ({
              prefix: `p${idx}`,
              title: `부분곱 ${idx + 1}`,
              digits: row.digits,
            }))
          : []),
        ...(config.resultDisplay === "answer"
          ? [{ prefix: "res", title: "결과", digits: meta.resultStr }]
          : []),
      ]
    : [];

  const hasInteractiveBlanks =
    config.resultDisplay === "blanks" || (config.blankKeys?.length ?? 0) > 0;

  return (
    <div
      className="avatar-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="곱셈 교구 추가"
      onClick={onClose}
    >
      <form
        className="avatar-modal-container mult-modal-container"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!meta.valid) return;
          onInsert(config, syncAnswers);
          onClose();
        }}
      >
        <div className="avatar-modal-header">
          <div className="avatar-modal-title">
            <span className="avatar-brand-mark" aria-hidden="true">×</span>
            <span>곱셈 교구 만들기</span>
            <span className="avatar-modal-badge">세로셈 · 가로셈 · 빈칸 · 기호</span>
          </div>
          <button type="button" className="avatar-modal-close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="mult-modal-body">
          {/* Left: Universal Controls */}
          <div className="mult-controls-pane">
            {/* 1. Layout format */}
            <div className="avatar-input-group">
              <label className="avatar-input-label">식 형식</label>
              <div className="avatar-segmented" style={{ gridTemplateColumns: "1fr 1fr" }} role="tablist">
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={config.mode === opt.id}
                    className={`avatar-seg-btn ${config.mode === opt.id ? "active" : ""}`}
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        mode: opt.id,
                        resultDisplay:
                          opt.id === "vertical" && prev.resultDisplay === "none"
                            ? "answer"
                            : prev.resultDisplay,
                      }))
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Operands */}
            <div className="mult-two-col">
              <div className="avatar-input-group">
                <label className="avatar-input-label">
                  {isVertical ? "곱해지는 수 (윗수)" : "곱해지는 수 (첫째 수)"}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  value={config.topNumber}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      topNumber: e.target.value.replace(/[^0-9]/g, "").slice(0, 5),
                      highlightRowIndex: null,
                    }))
                  }
                  placeholder="예: 123"
                />
              </div>

              <div className="avatar-input-group">
                <label className="avatar-input-label">
                  {isVertical ? "곱하는 수 (아랫수)" : "곱하는 수 (둘째 수)"}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  value={config.bottomNumber}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      bottomNumber: e.target.value.replace(/[^0-9]/g, "").slice(0, 4),
                      highlightRowIndex: null,
                    }))
                  }
                  placeholder="예: 4"
                />
              </div>
            </div>

            {/* 3. Vertical Display Options */}
            {isVertical && (
              <div className="avatar-input-group">
                <label className="avatar-input-label">표시 옵션</label>
                <label className="avatar-checkbox-row">
                  <input
                    type="checkbox"
                    checked={config.showPartialProducts}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        showPartialProducts: e.target.checked,
                        highlightRowIndex: e.target.checked ? prev.highlightRowIndex : null,
                      }))
                    }
                  />
                  <span className="avatar-checkbox-label">부분곱(계산 과정) 표시</span>
                </label>

                <label className="avatar-checkbox-row" style={{ marginTop: 6 }}>
                  <input
                    type="checkbox"
                    checked={config.showGridLines}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showGridLines: e.target.checked }))
                    }
                  />
                  <span className="avatar-checkbox-label">자리값 세로선 표시</span>
                </label>
              </div>
            )}

            {/* Optional partial product highlight */}
            {isVertical && config.showPartialProducts && meta.partialRows.length > 0 && (
              <div className="avatar-input-group">
                <label className="avatar-input-label">부분곱 강조</label>
                <div className="avatar-filter-pills">
                  <button
                    type="button"
                    className={`avatar-pill-btn ${config.highlightRowIndex === null ? "active" : ""}`}
                    onClick={() => setConfig((prev) => ({ ...prev, highlightRowIndex: null }))}
                  >
                    없음
                  </button>
                  {meta.partialRows.map((row, idx) => (
                    <button
                      key={`${row.value}-${idx}`}
                      type="button"
                      className={`avatar-pill-btn ${config.highlightRowIndex === idx ? "active" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, highlightRowIndex: idx }))}
                    >
                      {row.digits} ({row.explanation})
                    </button>
                  ))}
                </div>
                {config.highlightRowIndex !== null && (
                  <div className="avatar-swatch-strip" style={{ marginTop: 6 }}>
                    {MULTIPLICATION_HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`avatar-dot-swatch ${config.highlightColor === c.color ? "active" : ""}`}
                        style={{ backgroundColor: c.color }}
                        title={c.label}
                        onClick={() => setConfig((prev) => ({ ...prev, highlightColor: c.color }))}
                      />
                    ))}
                  </div>
                )}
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
                    className={`avatar-pill-btn ${config.resultDisplay === opt.id ? "active" : ""}`}
                    onClick={() => setConfig((prev) => ({ ...prev, resultDisplay: opt.id }))}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {config.resultDisplay === "symbols" && (
                <div className="avatar-segmented" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
                  <button
                    type="button"
                    className={`avatar-seg-btn ${config.symbolSet === "number" ? "active" : ""}`}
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

              {config.resultDisplay === "custom" && (
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  style={{ marginTop: 6 }}
                  value={config.customResult}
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
                        {row.digits.split("").map((d, idx) => {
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

            {hasInteractiveBlanks && (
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
              {meta.valid ? (
                <svg
                  viewBox={`0 0 ${vw} ${vh}`}
                  className="mult-preview-svg"
                  aria-label="곱셈 식 미리보기"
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
                          rx={shape.cornerRadius ?? (shape.interaction?.role === "answer" ? 8 : 0)}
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
            {meta.valid && (
              <div className="mult-preview-summary">
                계산 결과: <strong>{meta.topStr} × {meta.bottomStr} = {meta.resultStr}</strong>
              </div>
            )}
          </div>
        </div>

        <div className="avatar-modal-footer">
          <div className="avatar-footer-hint">
            <div className="avatar-footer-sub">
              고정 자리값 격자의 네이티브 슬롯(TextSlot / LineSlot / RectSlot)으로 깔끔하게 삽입됩니다.
            </div>
          </div>
          <div className="avatar-footer-actions">
            <button type="button" className="avatar-btn-cancel" onClick={onClose}>
              취소
            </button>
            <button type="submit" className="avatar-btn-insert" disabled={!meta.valid}>
              캔버스에 삽입
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
