import {
  STYLE_COLORS,
  type DashMode,
  type FillMode,
  type SelectionStyleState,
  type ShapeStyleState,
  type SizeKey,
  type StyleCapabilities,
} from "./shapeStyle";

interface StylePanelProps {
  state: SelectionStyleState;
  caps: StyleCapabilities;
  targetLabel: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onChange: (patch: Partial<ShapeStyleState>) => void;
}

const FILL_MODES: Array<{ key: FillMode; label: string }> = [
  { key: "none", label: "채우기 없음" },
  { key: "semi", label: "연한 채우기" },
  { key: "solid", label: "채움" },
  { key: "hatch", label: "빗금 채우기" },
];

const DASH_MODES: Array<{ key: DashMode; label: string }> = [
  { key: "solid", label: "실선" },
  { key: "dashed", label: "파선" },
  { key: "dotted", label: "점선" },
];

const SIZE_KEYS: Array<{ key: SizeKey; label: string }> = [
  { key: "s", label: "S" },
  { key: "m", label: "M" },
  { key: "l", label: "L" },
  { key: "xl", label: "XL" },
];

export function StylePanel({
  state,
  caps,
  targetLabel,
  collapsed,
  onToggleCollapsed,
  onChange,
}: StylePanelProps) {
  const activeColorToken = state.color && state.color !== "mixed"
    ? STYLE_COLORS.find((c) => c.key === state.color)
    : undefined;

  const sliderOpacity = typeof state.opacity === "number" ? state.opacity : 1;
  const opacityLabel = state.opacity === "mixed"
    ? "혼합"
    : `${Math.round(sliderOpacity * 100)}%`;

  if (collapsed) {
    return (
      <div
        className="editor-style-panel is-collapsed"
        role="region"
        aria-label="스타일 패널"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="editor-style-collapse-pill"
          aria-expanded="false"
          aria-label="스타일 패널 펼치기"
          title={`${targetLabel} — 스타일 패널 펼치기`}
          onClick={onToggleCollapsed}
        >
          <span
            className="editor-style-dot-preview"
            style={{ background: activeColorToken?.stroke ?? "#1E293B" }}
            aria-hidden="true"
          />
          <span>스타일</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="editor-style-panel"
      role="region"
      aria-label="도형 스타일"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="editor-style-header">
        <span className="editor-style-target" title={targetLabel}>{targetLabel}</span>
        <button
          type="button"
          className="editor-style-collapse-btn"
          aria-expanded="true"
          aria-label="스타일 패널 접기"
          title="접기"
          onClick={onToggleCollapsed}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 10l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {caps.color ? (
        <div className="editor-style-colors" role="group" aria-label="색상">
          {STYLE_COLORS.map((token) => {
            const pressed = state.color === token.key;
            return (
              <button
                key={token.key}
                type="button"
                className={`editor-style-color-btn${pressed ? " is-active" : ""}`}
                aria-label={token.label}
                title={token.label}
                aria-pressed={pressed}
                onClick={() => onChange({ color: token.key })}
              >
                <span className="editor-style-color-dot" style={{ background: token.stroke }} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      ) : null}

      {caps.opacity ? (
        <div className="editor-style-opacity">
          <input
            type="range"
            className="editor-style-opacity-slider"
            min={0.1}
            max={1}
            step={0.05}
            value={sliderOpacity}
            aria-label="투명도"
            title={`투명도 ${opacityLabel}`}
            onChange={(e) => onChange({ opacity: Number(e.target.value) })}
          />
          <span className="editor-style-opacity-val">{opacityLabel}</span>
        </div>
      ) : null}

      {(caps.color || caps.opacity) && (caps.fill || caps.dash || caps.size) ? (
        <div className="editor-style-divider" aria-hidden="true" />
      ) : null}

      {caps.fill ? (
        <div className="editor-style-row" role="group" aria-label="채우기">
          {FILL_MODES.map((item) => {
            const pressed = state.fill === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`editor-style-opt-btn${pressed ? " is-active" : ""}`}
                aria-label={item.label}
                title={item.label}
                aria-pressed={pressed}
                onClick={() => onChange({ fill: item.key })}
              >
                <FillModeIcon mode={item.key} />
              </button>
            );
          })}
        </div>
      ) : null}

      {caps.dash ? (
        <div className="editor-style-row is-three" role="group" aria-label="선 모양">
          {DASH_MODES.map((item) => {
            const pressed = state.dash === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`editor-style-opt-btn${pressed ? " is-active" : ""}`}
                aria-label={item.label}
                title={item.label}
                aria-pressed={pressed}
                onClick={() => onChange({ dash: item.key })}
              >
                <DashModeIcon mode={item.key} />
              </button>
            );
          })}
        </div>
      ) : null}

      {caps.size ? (
        <div className="editor-style-row" role="group" aria-label="크기">
          {SIZE_KEYS.map((item) => {
            const pressed = state.size === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`editor-style-size-btn${pressed ? " is-active" : ""}`}
                aria-label={`크기 ${item.label}`}
                title={`크기 ${item.label}`}
                aria-pressed={pressed}
                onClick={() => onChange({ size: item.key })}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function FillModeIcon({ mode }: { mode: FillMode }) {
  switch (mode) {
    case "none":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="4" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <line x1="5" y1="15" x2="15" y2="5" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case "semi":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="4" width="12" height="12" rx="2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "solid":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="4" width="12" height="12" rx="2" fill="currentColor" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "hatch":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="4" width="12" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M5 10l5-5M5 14l9-9M8 15l7-7M12 15l3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case "paper":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="4" width="12" height="12" rx="2" fill="#ffffff" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
  }
}

function DashModeIcon({ mode }: { mode: DashMode }) {
  switch (mode) {
    case "solid":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      );
    case "dashed":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3.5 2.5" />
        </svg>
      );
    case "dotted":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="1.5 2.6" strokeLinecap="round" />
        </svg>
      );
  }
}
