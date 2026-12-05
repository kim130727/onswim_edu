/* Lucian UX/UI Prompt #015 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#015 */
import React, { useMemo, useState } from "react";
import {
  NUMBER_CARD_THEMES,
  buildNumberCardShapes,
  type NumberCardTheme,
  type NumberCardsConfig,
} from "./numberCardsTool";

interface NumberCardsModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (config: NumberCardsConfig) => void;
}

const DEFAULT_CARDS = ["6", "8", "9", "7"];

export const NumberCardsModal: React.FC<NumberCardsModalProps> = ({
  open,
  onClose,
  onInsert,
}) => {
  const [cards, setCards] = useState<string[]>(DEFAULT_CARDS);
  const [theme, setTheme] = useState<NumberCardTheme>("lucian_indigo");
  const [cardWidth, setCardWidth] = useState(68);
  const [cardHeight, setCardHeight] = useState(82);
  const [gap, setGap] = useState(20);
  const [showTopPip, setShowTopPip] = useState(true);

  const config: NumberCardsConfig = useMemo(
    () => ({ cards, theme, cardWidth, cardHeight, gap, showTopPip }),
    [cards, theme, cardWidth, cardHeight, gap, showTopPip],
  );

  const previewBuild = useMemo(() => {
    let seq = 0;
    return buildNumberCardShapes(config, { x: 18, y: 18 }, (p) => `${p}_${++seq}`);
  }, [config]);

  if (!open) return null;

  const setCardCount = (nextCount: number) => {
    const clamped = Math.max(2, Math.min(8, nextCount));
    setCards((prev) => {
      if (clamped <= prev.length) return prev.slice(0, clamped);
      const next = [...prev];
      while (next.length < clamped) {
        next.push(String(Math.floor(Math.random() * 9) + 1));
      }
      return next;
    });
  };

  const handleRandomDigits = () => {
    const pool = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    setCards((prev) => prev.map((_, idx) => pool[idx % pool.length]));
  };

  const vw = Math.max(260, previewBuild.width + 36);
  const vh = Math.max(120, previewBuild.height + 36);

  return (
    <div
      className="avatar-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="수 카드 교구 추가"
      onClick={onClose}
    >
      <form
        className="avatar-modal-container mult-modal-container"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onInsert(config);
          onClose();
        }}
      >
        <div className="avatar-modal-header">
          <div className="avatar-modal-title">
            <span className="avatar-brand-mark" aria-hidden="true">7</span>
            <span>수 카드 만들기</span>
            <span className="avatar-modal-badge">Lucian 입체 카드 · {cards.length}장</span>
          </div>
          <button type="button" className="avatar-modal-close" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="mult-modal-body">
          {/* Left: Controls */}
          <div className="mult-controls-pane">
            {/* Card Count */}
            <div className="avatar-input-group">
              <div className="mult-blank-header">
                <label className="avatar-input-label">카드 개수 ({cards.length}장)</label>
                <div className="ncard-stepper">
                  <button
                    type="button"
                    className="avatar-ghost-btn"
                    disabled={cards.length <= 2}
                    onClick={() => setCardCount(cards.length - 1)}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="avatar-ghost-btn"
                    disabled={cards.length >= 8}
                    onClick={() => setCardCount(cards.length + 1)}
                  >
                    +
                  </button>
                  <button type="button" className="avatar-ghost-btn" onClick={handleRandomDigits}>
                    랜덤 숫자
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={2}
                max={8}
                step={1}
                value={cards.length}
                onChange={(e) => setCardCount(Number(e.target.value))}
              />
            </div>

            {/* Per-card values */}
            <div className="avatar-input-group">
              <label className="avatar-input-label">각 카드의 숫자 (최대 3자리)</label>
              <div className="ncard-inputs-grid">
                {cards.map((val, idx) => (
                  <label key={`card-in-${idx}`} className="ncard-input-item">
                    <span>{idx + 1}번</span>
                    <input
                      type="text"
                      className="avatar-text-input ncard-digit-input"
                      value={val}
                      maxLength={3}
                      onChange={(e) => {
                        const nextVal = e.target.value.slice(0, 3);
                        setCards((prev) => prev.map((c, i) => (i === idx ? nextVal : c)));
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Lucian #015 Radio Card Theme Selector */}
            <div className="avatar-input-group">
              <label className="avatar-input-label">카드 디자인 스타일</label>
              <div className="ncard-theme-grid" role="radiogroup" aria-label="수 카드 디자인">
                {NUMBER_CARD_THEMES.map((t) => {
                  const active = theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`ncard-theme-card ${active ? "is-active" : ""}`}
                      onClick={() => setTheme(t.id)}
                    >
                      <span className="ncard-theme-dot" style={{ backgroundColor: t.swatch }} />
                      <span className="ncard-theme-meta">
                        <strong>{t.label}</strong>
                        <small>{t.desc}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mult-two-col">
              <div className="avatar-input-group">
                <label className="avatar-input-label">카드 크기 ({cardWidth}×{cardHeight})</label>
                <input
                  type="range"
                  min={52}
                  max={92}
                  step={4}
                  value={cardWidth}
                  onChange={(e) => {
                    const nextW = Number(e.target.value);
                    setCardWidth(nextW);
                    setCardHeight(Math.round(nextW * 1.2));
                  }}
                />
              </div>
              <div className="avatar-input-group">
                <label className="avatar-input-label">카드 간격 ({gap}px)</label>
                <input
                  type="range"
                  min={8}
                  max={40}
                  step={2}
                  value={gap}
                  onChange={(e) => setGap(Number(e.target.value))}
                />
              </div>
            </div>

            <label className="avatar-checkbox-row">
              <input
                type="checkbox"
                checked={showTopPip}
                onChange={(e) => setShowTopPip(e.target.checked)}
              />
              <span className="avatar-checkbox-label">상단 포인트 바(에디토리얼 디테일) 표시</span>
            </label>
          </div>

          {/* Right: Live SVG Preview */}
          <div className="avatar-stage-pane mult-preview-pane">
            <div className="mult-preview-card">
              <svg viewBox={`0 0 ${vw} ${vh}`} className="mult-preview-svg" aria-label="수 카드 미리보기">
                {previewBuild.shapes.map((shape) => {
                  if (shape.type === "rect") {
                    return (
                      <rect
                        key={shape.id}
                        x={shape.x}
                        y={shape.y}
                        width={shape.width}
                        height={shape.height}
                        rx={shape.cornerRadius ?? 0}
                        fill={shape.fill}
                        stroke={shape.stroke}
                        strokeWidth={shape.strokeWidth}
                      />
                    );
                  }
                  if (shape.type === "text") {
                    const w = shape.width ?? 0;
                    return (
                      <text
                        key={shape.id}
                        x={shape.x + w / 2}
                        y={shape.y + shape.fontSize * 0.9}
                        textAnchor="middle"
                        fontSize={shape.fontSize}
                        fontWeight="700"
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
            </div>
            <div className="mult-preview-summary">
              카드: <strong>{cards.map((c) => c || "0").join(" · ")}</strong>
            </div>
          </div>
        </div>

        <div className="avatar-modal-footer">
          <div className="avatar-footer-hint">
            <div className="avatar-footer-sub">
              둥근 입체 레이어(RectSlot + TextSlot)로 생성되어 인쇄·모바일에서도 선명합니다.
            </div>
          </div>
          <div className="avatar-footer-actions">
            <button type="button" className="avatar-btn-cancel" onClick={onClose}>
              취소
            </button>
            <button type="submit" className="avatar-btn-insert">
              캔버스에 삽입
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
