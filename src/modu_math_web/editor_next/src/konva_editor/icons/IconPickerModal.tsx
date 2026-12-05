import React, { useEffect, useMemo, useState } from "react";
import {
  ICON_CATEGORIES,
  ICON_COLOR_PALETTE,
  MATH_ICON_CATALOG,
  encodeIconUri,
  getMathIconMeta,
  normalizeMathIconConfig,
  type MathIconCategory,
  type MathIconConfig,
  type MathIconName,
} from "./mathIconCatalog";
import { renderMathIconDataUri } from "./mathIconRenderer";

interface IconPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertIcon: (config: MathIconConfig, iconUri: string) => void;
  initialConfig?: MathIconConfig;
  isEditing?: boolean;
}

export const IconPickerModal: React.FC<IconPickerModalProps> = ({
  isOpen,
  onClose,
  onInsertIcon,
  initialConfig,
  isEditing = false,
}) => {
  const [config, setConfig] = useState<MathIconConfig>(() =>
    normalizeMathIconConfig(initialConfig ?? { name: "beaker" }),
  );
  const [category, setCategory] = useState<MathIconCategory | "all">("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setConfig(normalizeMathIconConfig(initialConfig ?? { name: "beaker" }));
    setQuery("");
  }, [isOpen, initialConfig]);

  const activeMeta = useMemo(() => getMathIconMeta(config.name), [config.name]);
  const previewSrc = useMemo(() => renderMathIconDataUri(config), [config]);
  const iconUri = useMemo(() => encodeIconUri(config), [config]);
  const byteSize = useMemo(() => new TextEncoder().encode(iconUri).length, [iconUri]);

  const filteredIcons = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MATH_ICON_CATALOG.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  if (!isOpen) return null;

  const handleSelectIcon = (name: MathIconName) => {
    const nextMeta = getMathIconMeta(name);
    setConfig((prev) => ({
      ...prev,
      name,
      color: nextMeta.defaultColor,
      fillLevel: nextMeta.supportsFill ? (prev.fillLevel > 0 ? prev.fillLevel : 0.65) : 0,
      tilt: nextMeta.supportsTilt ? prev.tilt : 0,
    }));
  };

  const handleInsert = () => {
    onInsertIcon(config, iconUri);
    onClose();
  };

  return (
    <div className="avatar-modal-overlay" onClick={onClose}>
      <div
        className="avatar-modal-container icon-picker-container"
        role="dialog"
        aria-modal="true"
        aria-label="수학 아이콘 라이브러리"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="avatar-modal-header">
          <div className="avatar-modal-title">
            <span className="avatar-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 3h6v4.5l4.2 7.3A3 3 0 0 1 16.6 19H7.4a3 3 0 0 1-2.6-4.2L9 7.5V3Z" />
                <path d="M7.5 14h9" />
              </svg>
            </span>
            <span>수학 아이콘</span>
            <span className="avatar-modal-badge">IconSlot · {byteSize}B</span>
          </div>
          <button type="button" className="avatar-modal-close" onClick={onClose} title="닫기" aria-label="닫기">
            ✕
          </button>
        </div>

        <div className="icon-picker-body">
          {/* Left: Search, Category Pills & Icon Grid */}
          <div className="icon-picker-left">
            <div className="icon-picker-toolbar">
              <input
                type="search"
                className="avatar-text-input icon-search-input"
                placeholder="아이콘 검색 (예: 물병, 비커, 저울, 고구마, 체리...)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="avatar-filter-pills" role="tablist" aria-label="아이콘 분류">
                {ICON_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={category === cat.id}
                    className={`avatar-pill-btn ${category === cat.id ? "active" : ""}`}
                    onClick={() => setCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="icon-picker-scroll">
              <div className="icon-picker-grid">
                {filteredIcons.map((item) => {
                  const thumb = renderMathIconDataUri({ name: item.id, color: item.defaultColor });
                  const selected = config.name === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`avatar-part-tile icon-tile ${selected ? "selected" : ""}`}
                      onClick={() => handleSelectIcon(item.id)}
                      aria-pressed={selected}
                    >
                      <div className="icon-tile-thumb">
                        <img src={thumb} alt={item.label} />
                      </div>
                      <span className="avatar-part-name">{item.label}</span>
                    </button>
                  );
                })}
                {filteredIcons.length === 0 && (
                  <div className="icon-empty-state">검색 결과가 없습니다.</div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Live Preview & Properties */}
          <div className="avatar-stage-pane icon-picker-right">
            <div className="icon-preview-box">
              <img src={previewSrc} alt={activeMeta.label} className="icon-preview-img" />
              <div className="icon-preview-name">{activeMeta.label}</div>
            </div>

            <div className="icon-props-panel">
              <div className="avatar-input-group">
                <label className="avatar-input-label">라벨 / 단위 표기 (선택)</label>
                <input
                  type="text"
                  className="avatar-text-input"
                  value={config.label}
                  placeholder="예: 500 mL, 1 kg, ㉮"
                  maxLength={20}
                  onChange={(e) => setConfig((prev) => ({ ...prev, label: e.target.value }))}
                />
              </div>

              <div className="avatar-input-group">
                <label className="avatar-input-label">강조 색상</label>
                <div className="avatar-swatch-strip">
                  <button
                    type="button"
                    className={`avatar-dot-swatch ${config.color.toLowerCase() === activeMeta.defaultColor.toLowerCase() ? "active" : ""}`}
                    style={{ backgroundColor: activeMeta.defaultColor }}
                    title="기본 색상"
                    onClick={() => setConfig((prev) => ({ ...prev, color: activeMeta.defaultColor }))}
                  />
                  {ICON_COLOR_PALETTE.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`avatar-dot-swatch ${config.color.toLowerCase() === c.color.toLowerCase() ? "active" : ""}`}
                      style={{ backgroundColor: c.color }}
                      title={c.name}
                      onClick={() => setConfig((prev) => ({ ...prev, color: c.color }))}
                    />
                  ))}
                </div>
              </div>

              {activeMeta.supportsFill && (
                <div className="avatar-input-group">
                  <label className="avatar-input-label">
                    담긴 양 ({Math.round(config.fillLevel * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(config.fillLevel * 100)}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, fillLevel: Number(e.target.value) / 100 }))
                    }
                  />
                </div>
              )}

              {activeMeta.supportsTilt && (
                <div className="avatar-input-group">
                  <label className="avatar-input-label">저울 기울기</label>
                  <div className="avatar-segmented">
                    {(
                      [
                        { v: -1, label: "왼쪽 무거움" },
                        { v: 0, label: "수평" },
                        { v: 1, label: "오른쪽 무거움" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        className={`avatar-seg-btn ${config.tilt === opt.v ? "active" : ""}`}
                        onClick={() => setConfig((prev) => ({ ...prev, tilt: opt.v }))}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="avatar-modal-footer">
          <div className="avatar-footer-hint">
            <div className="avatar-footer-sub">
              Base64 이미지 대신 선언적 Python DSL <code>IconSlot(name=&quot;{config.name}&quot;, ...)</code>으로 저장됩니다.
            </div>
          </div>
          <div className="avatar-footer-actions">
            <button type="button" className="avatar-btn-cancel" onClick={onClose}>
              취소
            </button>
            <button type="button" className="avatar-btn-insert" onClick={handleInsert}>
              {isEditing ? "아이콘 수정 완료" : "캔버스에 삽입"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
