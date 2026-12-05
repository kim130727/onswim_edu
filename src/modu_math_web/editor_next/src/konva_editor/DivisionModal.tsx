import React, { useMemo, useState } from "react";
import {
  buildDivisionShapes,
  computeDivisionMeta,
  type DivisionConfig,
  type DivisionMode,
  type DivisionResultDisplay,
} from "./divisionTool";

interface DivisionModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (config: DivisionConfig, syncAnswers: boolean) => void;
}

const MODE_TABS: Array<{ id: DivisionMode; label: string }> = [
  { id: "horizontal", label: "가로셈 나눗셈" },
  { id: "long_division", label: "세로셈 나눗셈" },
  { id: "check_equation", label: "검산식" },
];

const PRESETS: Array<{ label: string; config: DivisionConfig }> = [
  {
    label: "□ ÷ 2",
    config: {
      mode: "horizontal",
      dividend: "16",
      divisor: "2",
      showSteps: false,
      showGridLines: false,
      resultDisplay: "none",
      blankWholeDividend: true,
      blankWholeDivisor: false,
      blankKeys: [],
    },
  },
  {
    label: "59 ÷ 5",
    config: {
      mode: "horizontal",
      dividend: "59",
      divisor: "5",
      showSteps: false,
      showGridLines: false,
      resultDisplay: "none",
      blankWholeDividend: false,
      blankWholeDivisor: false,
      blankKeys: [],
    },
  },
  {
    label: "59 ÷ 5 세로셈",
    config: {
      mode: "long_division",
      dividend: "59",
      divisor: "5",
      showSteps: true,
      showGridLines: false,
      resultDisplay: "blanks",
      blankWholeDividend: false,
      blankWholeDivisor: false,
      blankKeys: [],
    },
  },
  {
    label: "3□8 ÷ 4 자리 빈칸",
    config: {
      mode: "long_division",
      dividend: "348",
      divisor: "4",
      showSteps: true,
      showGridLines: true,
      resultDisplay: "answer",
      blankWholeDividend: false,
      blankWholeDivisor: false,
      blankKeys: ["divd:1", "quot:0"],
    },
  },
  {
    label: "5 × 11 + 4 = 59 검산",
    config: {
      mode: "check_equation",
      dividend: "59",
      divisor: "5",
      showSteps: false,
      showGridLines: false,
      resultDisplay: "blanks",
      blankWholeDividend: false,
      blankWholeDivisor: false,
      blankKeys: [],
    },
  },
];

export const DivisionModal: React.FC<DivisionModalProps> = ({ open, onClose, onInsert }) => {
  const [config, setConfig] = useState<DivisionConfig>(() => ({ ...PRESETS[1].config }));
  const [syncAnswers, setSyncAnswers] = useState(true);

  const meta = useMemo(() => computeDivisionMeta(config), [config]);

  const previewBuild = useMemo(() => {
    let seq = 0;
    return buildDivisionShapes(config, { x: 18, y: 16 }, (p) => `${p}_${++seq}`);
  }, [config]);

  if (!open) return null;

  const toggleBlankKey = (key: string) => {
    setConfig((prev) => {
      const cur = new Set(prev.blankKeys ?? []);
      if (cur.has(key)) cur.delete(key);
      else cur.add(key);
      return { ...prev, blankKeys: Array.from(cur) };
    });
  };

  const placeName = (placeFromRight: number) =>
    ["일", "십", "백", "천", "만"][placeFromRight] ?? `${placeFromRight + 1}`;

  const vw = Math.max(220, previewBuild.width + 36);
  const vh = Math.max(110, previewBuild.height + 32);

  return (
    <div
      className="avatar-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="나눗셈 교구 추가"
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
            <span className="avatar-brand-mark" aria-hidden="true">÷</span>
            <span>나눗셈 교구 만들기</span>
            <span className="avatar-modal-badge">가로셈 · 세로셈 · 검산식 · 자리별 빈칸</span>
          </div>
          <button type="button" className="avatar-modal-close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="mult-preset-bar">
          <span className="mult-preset-label">빠른 예시</span>
          <div className="avatar-filter-pills">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="avatar-pill-btn"
                onClick={() => setConfig({ ...p.config, blankKeys: [...p.config.blankKeys] })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mult-modal-body">
          <div className="mult-controls-pane">
            <div className="avatar-input-group">
              <label className="avatar-input-label">문제 유형</label>
              <div className="mult-mode-grid" role="tablist">
                {MODE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={config.mode === tab.id}
                    className={`avatar-pill-btn ${config.mode === tab.id ? "active" : ""}`}
                    onClick={() => setConfig((prev) => ({ ...prev, mode: tab.id }))}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mult-two-col">
              <div className="avatar-input-group">
                <label className="avatar-input-label">나누어지는 수</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  value={config.dividend}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      dividend: e.target.value.replace(/[^0-9]/g, "").slice(0, 5),
                    }))
                  }
                  placeholder="예: 59"
                />
              </div>

              <div className="avatar-input-group">
                <label className="avatar-input-label">나누는 수</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="avatar-text-input"
                  value={config.divisor}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      divisor: e.target.value.replace(/[^0-9]/g, "").slice(0, 3),
                    }))
                  }
                  placeholder="예: 5"
                />
              </div>
            </div>

            {config.mode === "long_division" && (
              <div className="mult-two-col">
                <label className="avatar-checkbox-row">
                  <input
                    type="checkbox"
                    checked={config.showSteps}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showSteps: e.target.checked }))
                    }
                  />
                  <span className="avatar-checkbox-label">풀이 과정·나머지 표시</span>
                </label>
                <label className="avatar-checkbox-row">
                  <input
                    type="checkbox"
                    checked={config.showGridLines}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, showGridLines: e.target.checked }))
                    }
                  />
                  <span className="avatar-checkbox-label">자리값 세로 격자선</span>
                </label>
              </div>
            )}

            <div className="avatar-input-group">
              <label className="avatar-input-label">몫·나머지 표시</label>
              <div className="avatar-filter-pills">
                {(
                  [
                    { id: "none", label: "식만 표시" },
                    { id: "answer", label: "정답 표시" },
                    { id: "blanks", label: "정답 빈칸 □" },
                  ] as Array<{ id: DivisionResultDisplay; label: string }>
                ).map((opt) => (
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
            </div>

            {/* Whole-operand blank toggles (e.g., □ ÷ 2) */}
            <div className="mult-two-col">
              <label className="avatar-checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(config.blankWholeDividend)}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, blankWholeDividend: e.target.checked }))
                  }
                />
                <span className="avatar-checkbox-label">나누어지는 수 전체 □</span>
              </label>
              <label className="avatar-checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(config.blankWholeDivisor)}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, blankWholeDivisor: e.target.checked }))
                  }
                />
                <span className="avatar-checkbox-label">나누는 수 전체 □</span>
              </label>
            </div>

            {/* Per-digit blank toggles */}
            {meta.valid && (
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
                  {(
                    [
                      ...(!config.blankWholeDividend
                        ? [{ prefix: "divd", title: "나누어지는 수", digits: meta.dividendStr }]
                        : []),
                      ...(!config.blankWholeDivisor
                        ? [{ prefix: "divs", title: "나누는 수", digits: meta.divisorStr }]
                        : []),
                      ...(config.resultDisplay === "answer"
                        ? [{ prefix: "quot", title: "몫", digits: meta.quotientStr }]
                        : []),
                      ...(config.resultDisplay === "answer" && meta.remainder > 0
                        ? [{ prefix: "rem", title: "나머지", digits: meta.remainderStr }]
                        : []),
                    ] as const
                  ).map((row) => (
                    <div key={row.prefix} className="mult-blank-row">
                      <span className="mult-blank-row-title">{row.title}</span>
                      <div className="mult-digit-chips">
                        {row.digits.split("").map((d, idx) => {
                          const place = row.digits.length - 1 - idx;
                          const key = `${row.prefix}:${place}`;
                          const isBlank = config.blankKeys.includes(key);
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

            {previewBuild.answers.length > 0 && (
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
                  aria-label="나눗셈 식 미리보기"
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
                    if (shape.type === "path") {
                      return (
                        <g key={shape.id} transform={`translate(${shape.x}, ${shape.y})`}>
                          <path
                            d={shape.d}
                            fill={shape.fill || "none"}
                            stroke={shape.stroke}
                            strokeWidth={shape.strokeWidth}
                            strokeLinecap="round"
                          />
                        </g>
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
            {meta.valid && (
              <div className="mult-preview-summary">
                몫: <strong>{meta.quotientStr}</strong>
                {meta.remainder > 0 ? (
                  <>
                    {" "}· 나머지: <strong>{meta.remainderStr}</strong>
                  </>
                ) : (
                  " (나누어떨어짐)"
                )}
              </div>
            )}
          </div>
        </div>

        <div className="avatar-modal-footer">
          <div className="avatar-footer-hint">
            <div className="avatar-footer-sub">
              고정 격자의 네이티브 슬롯으로 삽입되며 지정한 자리 빈칸은 학생 입력칸으로 동작합니다.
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
