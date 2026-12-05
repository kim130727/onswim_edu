import React, { useEffect, useMemo, useState } from "react";
import {
  ACCESSORY_OPTIONS,
  BACKDROP_PALETTES,
  CLOTH_COLOR_PALETTES,
  DEFAULT_AVATAR_CONFIG,
  EYEBROWS_OPTIONS,
  EYES_OPTIONS,
  FRAMING_OPTIONS,
  GLASSES_OPTIONS,
  HAIR_COLOR_PALETTES,
  HAIR_OPTIONS,
  MOUTH_OPTIONS,
  NOSE_OPTIONS,
  POSE_OPTIONS,
  SKIN_TONE_PALETTES,
  encodeAvatarUri,
  generateRandomAvatarConfig,
  normalizeAvatarConfig,
  type AvatarConfig,
  type HairCategory,
} from "./avatarParts";
import {
  renderPartThumbnailDataUri,
  renderVectorAvatarDataUri,
  type PartThumbnailCategory,
} from "./vectorRenderer";

interface KidAvatarMakerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertAvatar: (config: AvatarConfig, avatarUri: string) => void;
  replacementTargets: { id: string; label: string }[];
  replacementTargetId: string;
  onReplacementTargetChange: (id: string) => void;
  initialConfig?: AvatarConfig;
}

type NavCategory =
  | "skin"
  | "hair"
  | "eyes"
  | "eyebrows"
  | "nose"
  | "mouth"
  | "glasses"
  | "accessory"
  | "pose"
  | "speech";

interface NavItem {
  id: NavCategory;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: "skin",
    label: "피부톤",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="10" cy="10" r="6.5" />
        <circle cx="10" cy="10" r="2.2" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: "hair",
    label: "머리카락",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <path d="M4.5 11.5C4.5 6.8 6.8 4.2 10 4.2s5.5 2.6 5.5 7.3" />
        <path d="M5 10.5c1.8-1.8 3.2-1.8 5 0 1.8-1.8 3.2-1.8 5 0" />
      </svg>
    ),
  },
  {
    id: "eyes",
    label: "눈",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M2.5 10s2.8-4.2 7.5-4.2S17.5 10 17.5 10s-2.8 4.2-7.5 4.2S2.5 10 2.5 10Z" />
        <circle cx="10" cy="10" r="2" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    id: "eyebrows",
    label: "눈썹",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M4 11.5C6.5 8 13.5 8 16 11.5" />
      </svg>
    ),
  },
  {
    id: "nose",
    label: "코",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10.5 4.5 8 13.5h4.2" />
      </svg>
    ),
  },
  {
    id: "mouth",
    label: "입",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M5.5 9.5c1.2 3 7.8 3 9 0" />
      </svg>
    ),
  },
  {
    id: "glasses",
    label: "안경류",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="6.2" cy="10.2" r="3.2" />
        <circle cx="13.8" cy="10.2" r="3.2" />
        <path d="M9.4 10.2h1.2" />
      </svg>
    ),
  },
  {
    id: "accessory",
    label: "액세서리",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="m10 3.2 1.8 4.4 4.7.5-3.5 3.1 1 4.6-4-2.4-4 2.4 1-4.6-3.5-3.1 4.7-.5L10 3.2Z" />
      </svg>
    ),
  },
  {
    id: "pose",
    label: "포즈 & 옷",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6.5 4.5 4 6.5l1.8 2.4 1.2-.8v7.4h6V8.1l1.2.8L16 6.5l-2.5-2-1.5 1.3a2.8 2.8 0 0 1-4 0L6.5 4.5Z" />
      </svg>
    ),
  },
  {
    id: "speech",
    label: "말풍선",
    icon: (
      <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v5A2.5 2.5 0 0 1 13.5 13H9l-3.2 2.8V13H6.5A2.5 2.5 0 0 1 4 10.5v-5Z" />
      </svg>
    ),
  },
];

const HAIR_FILTERS: Array<{ id: HairCategory; label: string }> = [
  { id: "all", label: "전체" },
  { id: "short", label: "짧은" },
  { id: "long", label: "긴" },
  { id: "covered", label: "모자·가려진" },
];

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export const KidAvatarMakerModal: React.FC<KidAvatarMakerModalProps> = ({
  isOpen,
  onClose,
  onInsertAvatar,
  replacementTargets,
  replacementTargetId,
  onReplacementTargetChange,
  initialConfig,
}) => {
  const [config, setConfig] = useState<AvatarConfig>(() =>
    initialConfig ? normalizeAvatarConfig(initialConfig) : { ...DEFAULT_AVATAR_CONFIG },
  );
  const [activeNav, setActiveNav] = useState<NavCategory>("hair");
  const [hairFilter, setHairFilter] = useState<HairCategory>("all");

  useEffect(() => {
    if (!isOpen) return;
    setConfig(initialConfig ? normalizeAvatarConfig(initialConfig) : { ...DEFAULT_AVATAR_CONFIG });
  }, [isOpen, initialConfig, replacementTargetId]);

  const previewDataUri = useMemo(() => renderVectorAvatarDataUri(config), [config]);
  const avatarUri = useMemo(() => encodeAvatarUri(config), [config]);
  const uriByteLength = useMemo(() => new TextEncoder().encode(avatarUri).length, [avatarUri]);

  const filteredHairOptions = useMemo(
    () => (hairFilter === "all" ? HAIR_OPTIONS : HAIR_OPTIONS.filter((h) => h.category === hairFilter)),
    [hairFilter],
  );

  if (!isOpen) return null;

  const handleShuffleCategory = () => {
    setConfig((prev) => {
      switch (activeNav) {
        case "skin":
          return { ...prev, skin: pickRandom(SKIN_TONE_PALETTES).id };
        case "hair":
          return {
            ...prev,
            hair: pickRandom(filteredHairOptions).id,
            hairColor: pickRandom(HAIR_COLOR_PALETTES).id,
          };
        case "eyes":
          return { ...prev, eyes: pickRandom(EYES_OPTIONS).id };
        case "eyebrows":
          return { ...prev, eyebrows: pickRandom(EYEBROWS_OPTIONS).id };
        case "nose":
          return { ...prev, nose: pickRandom(NOSE_OPTIONS).id };
        case "mouth":
          return { ...prev, mouth: pickRandom(MOUTH_OPTIONS).id };
        case "glasses":
          return { ...prev, glasses: pickRandom(GLASSES_OPTIONS).id };
        case "accessory":
          return { ...prev, accessory: pickRandom(ACCESSORY_OPTIONS).id };
        case "pose":
          return {
            ...prev,
            pose: pickRandom(POSE_OPTIONS).id,
            clothColor: pickRandom(CLOTH_COLOR_PALETTES).id,
          };
        default:
          return prev;
      }
    });
  };

  const handleClearCategory = () => {
    setConfig((prev) => {
      if (activeNav === "eyebrows") return { ...prev, eyebrows: "none" };
      if (activeNav === "nose") return { ...prev, nose: "none" };
      if (activeNav === "glasses") return { ...prev, glasses: "none" };
      if (activeNav === "accessory") return { ...prev, accessory: "none" };
      if (activeNav === "skin") return { ...prev, backdrop: "none" };
      return prev;
    });
  };

  const canClearCategory =
    activeNav === "eyebrows" ||
    activeNav === "nose" ||
    activeNav === "glasses" ||
    activeNav === "accessory";

  const handleRandomAll = () => {
    setConfig((prev) =>
      generateRandomAvatarConfig({
        framing: prev.framing,
        backdrop: prev.backdrop,
        hasSpeechBubble: prev.hasSpeechBubble,
        speechText: prev.speechText,
        bubblePosition: prev.bubblePosition,
      }),
    );
  };

  const handleReset = () => {
    setConfig({ ...DEFAULT_AVATAR_CONFIG });
  };

  const handleInsert = () => {
    onInsertAvatar(config, avatarUri);
    onClose();
  };

  const renderPartGrid = (
    category: PartThumbnailCategory,
    options: ReadonlyArray<{ id: string; label: string }>,
    selectedId: string,
    onSelect: (id: string) => void,
    tallCards = false,
  ) => (
    <div className={`avatar-part-grid ${tallCards ? "is-tall" : ""}`}>
      {options.map((item) => {
        const thumbSrc = renderPartThumbnailDataUri(category, item.id, config);
        const isSelected = selectedId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`avatar-part-tile ${isSelected ? "selected" : ""}`}
            onClick={() => onSelect(item.id)}
            title={item.label}
            aria-pressed={isSelected}
          >
            <div className="avatar-part-thumb">
              <img src={thumbSrc} alt={item.label} />
            </div>
            <span className="avatar-part-name">{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  const activeNavMeta = NAV_ITEMS.find((item) => item.id === activeNav) ?? NAV_ITEMS[0];

  return (
    <div className="avatar-modal-overlay" onClick={onClose}>
      <div
        className="avatar-modal-container"
        role="dialog"
        aria-modal="true"
        aria-label="캐릭터 스튜디오"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Editorial Header */}
        <div className="avatar-modal-header">
          <div className="avatar-modal-title">
            <span className="avatar-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="12" r="9" />
                <circle cx="9.2" cy="10.2" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="14.8" cy="10.2" r="1.1" fill="currentColor" stroke="none" />
                <path d="M8.8 14.2c1 1.6 5.4 1.6 6.4 0" strokeLinecap="round" />
              </svg>
            </span>
            <span>캐릭터 스튜디오</span>
            <span className="avatar-modal-badge">벡터 에디토리얼 · {uriByteLength}B</span>
          </div>
          <button type="button" className="avatar-modal-close" onClick={onClose} title="닫기" aria-label="닫기">
            ✕
          </button>
        </div>

        {/* 3-Pane Notion-Faces-Inspired Body */}
        <div className="avatar-modal-body">
          {/* Pane 1: Vertical Category Rail */}
          <nav className="avatar-nav-rail" aria-label="캐릭터 파츠 카테고리">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`avatar-nav-item ${activeNav === item.id ? "active" : ""}`}
                onClick={() => setActiveNav(item.id)}
              >
                <span className="avatar-nav-icon">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Pane 2: Contextual Part Picker */}
          <div className="avatar-picker-pane">
            <div className="avatar-picker-header">
              <div className="avatar-picker-title-row">
                <h3>{activeNavMeta.label}</h3>
                <div className="avatar-picker-tools">
                  {canClearCategory && (
                    <button type="button" className="avatar-ghost-btn" onClick={handleClearCategory}>
                      모두 지우기
                    </button>
                  )}
                  {activeNav !== "speech" && (
                    <button
                      type="button"
                      className="avatar-icon-btn"
                      onClick={handleShuffleCategory}
                      title={`${activeNavMeta.label} 랜덤`}
                      aria-label={`${activeNavMeta.label} 랜덤`}
                    >
                      <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 4h3v3" />
                        <path d="M3 15c3.5 0 5-3 7-5.5S13.5 4 17 4" />
                        <path d="M14 16h3v-3" />
                        <path d="M3 5c2.2 0 3.6 1.2 4.8 2.8" />
                        <path d="M11.6 12.6C13 14.4 14.5 16 17 16" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>

              {/* Contextual sub-bar for Hair */}
              {activeNav === "hair" && (
                <div className="avatar-subcontrols">
                  <div className="avatar-swatch-strip" role="group" aria-label="헤어 색상">
                    {HAIR_COLOR_PALETTES.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        className={`avatar-dot-swatch ${config.hairColor === h.id ? "active" : ""}`}
                        style={{ backgroundColor: h.color }}
                        onClick={() => setConfig((prev) => ({ ...prev, hairColor: h.id }))}
                        title={h.name}
                        aria-label={h.name}
                      />
                    ))}
                  </div>
                  <div className="avatar-filter-pills" role="tablist" aria-label="헤어 길이 필터">
                    {HAIR_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        role="tab"
                        aria-selected={hairFilter === f.id}
                        className={`avatar-pill-btn ${hairFilter === f.id ? "active" : ""}`}
                        onClick={() => setHairFilter(f.id)}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Contextual sub-bar for Pose & Clothes */}
              {activeNav === "pose" && (
                <div className="avatar-subcontrols">
                  <span className="avatar-sub-label">옷 색상</span>
                  <div className="avatar-swatch-strip" role="group" aria-label="옷 색상">
                    {CLOTH_COLOR_PALETTES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`avatar-dot-swatch ${config.clothColor === c.id ? "active" : ""}`}
                        style={{ backgroundColor: c.color }}
                        onClick={() => setConfig((prev) => ({ ...prev, clothColor: c.id }))}
                        title={c.name}
                        aria-label={c.name}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="avatar-picker-scroll">
              {activeNav === "skin" && (
                <div className="avatar-skin-panel">
                  <div className="avatar-field-label">피부톤</div>
                  <div className="avatar-skin-grid">
                    {SKIN_TONE_PALETTES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={`avatar-skin-card ${config.skin === s.id ? "selected" : ""}`}
                        onClick={() => setConfig((prev) => ({ ...prev, skin: s.id }))}
                      >
                        <span className="avatar-skin-circle" style={{ backgroundColor: s.color }} />
                        <span className="avatar-part-name">{s.name}</span>
                      </button>
                    ))}
                  </div>

                  <div className="avatar-field-label" style={{ marginTop: 20 }}>배경 프레임 (선택)</div>
                  <div className="avatar-skin-grid">
                    {BACKDROP_PALETTES.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`avatar-skin-card ${config.backdrop === b.id ? "selected" : ""}`}
                        onClick={() => setConfig((prev) => ({ ...prev, backdrop: b.id }))}
                      >
                        <span
                          className={`avatar-skin-circle ${b.id === "none" ? "is-transparent" : ""}`}
                          style={b.id === "none" ? undefined : { backgroundColor: b.color }}
                        />
                        <span className="avatar-part-name">{b.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeNav === "hair" &&
                renderPartGrid(
                  "hair",
                  filteredHairOptions,
                  config.hair,
                  (id) => setConfig((prev) => ({ ...prev, hair: id as AvatarConfig["hair"] })),
                  true,
                )}

              {activeNav === "eyes" &&
                renderPartGrid("eyes", EYES_OPTIONS, config.eyes, (id) =>
                  setConfig((prev) => ({ ...prev, eyes: id as AvatarConfig["eyes"] })),
                )}

              {activeNav === "eyebrows" &&
                renderPartGrid("eyebrows", EYEBROWS_OPTIONS, config.eyebrows, (id) =>
                  setConfig((prev) => ({ ...prev, eyebrows: id as AvatarConfig["eyebrows"] })),
                )}

              {activeNav === "nose" &&
                renderPartGrid("nose", NOSE_OPTIONS, config.nose, (id) =>
                  setConfig((prev) => ({ ...prev, nose: id as AvatarConfig["nose"] })),
                )}

              {activeNav === "mouth" &&
                renderPartGrid("mouth", MOUTH_OPTIONS, config.mouth, (id) =>
                  setConfig((prev) => ({ ...prev, mouth: id as AvatarConfig["mouth"] })),
                )}

              {activeNav === "glasses" &&
                renderPartGrid("glasses", GLASSES_OPTIONS, config.glasses, (id) =>
                  setConfig((prev) => ({ ...prev, glasses: id as AvatarConfig["glasses"] })),
                )}

              {activeNav === "accessory" &&
                renderPartGrid(
                  "accessory",
                  ACCESSORY_OPTIONS,
                  config.accessory,
                  (id) => setConfig((prev) => ({ ...prev, accessory: id as AvatarConfig["accessory"] })),
                  true,
                )}

              {activeNav === "pose" &&
                renderPartGrid(
                  "pose",
                  POSE_OPTIONS,
                  config.pose,
                  (id) =>
                    setConfig((prev) => ({
                      ...prev,
                      pose: id as AvatarConfig["pose"],
                      framing: prev.framing === "head" ? "upper" : prev.framing,
                    })),
                  true,
                )}

              {activeNav === "speech" && (
                <div className="avatar-speech-settings">
                  <label className="avatar-checkbox-row">
                    <input
                      type="checkbox"
                      checked={config.hasSpeechBubble ?? false}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, hasSpeechBubble: e.target.checked }))
                      }
                    />
                    <span className="avatar-checkbox-label">캐릭터 옆에 말풍선 함께 삽입하기</span>
                  </label>

                  {config.hasSpeechBubble && (
                    <div className="avatar-speech-inputs">
                      <div className="avatar-input-group">
                        <label className="avatar-input-label">말풍선 대사</label>
                        <input
                          type="text"
                          className="avatar-text-input"
                          value={config.speechText ?? ""}
                          placeholder="예: 문제를 꼼꼼하게 읽어보자!"
                          onChange={(e) =>
                            setConfig((prev) => ({ ...prev, speechText: e.target.value }))
                          }
                          maxLength={40}
                        />
                      </div>

                      <div className="avatar-input-group">
                        <label className="avatar-input-label">말풍선 위치</label>
                        <div className="avatar-bubble-pos-row">
                          {(
                            [
                              { id: "top-right", label: "우측 상단 ↗" },
                              { id: "right", label: "우측 중앙 →" },
                              { id: "top-left", label: "좌측 상단 ↖" },
                            ] as const
                          ).map((pos) => (
                            <button
                              key={pos.id}
                              type="button"
                              className={`avatar-pill-btn ${config.bubblePosition === pos.id ? "active" : ""}`}
                              onClick={() => setConfig((prev) => ({ ...prev, bubblePosition: pos.id }))}
                            >
                              {pos.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Pane 3: Large Live Preview Stage */}
          <div className="avatar-stage-pane">
            <div className="avatar-stage-canvas">
              <div className={`avatar-stage-frame is-${config.framing}`}>
                <img
                  src={previewDataUri}
                  alt="실시간 벡터 캐릭터 미리보기"
                  className="avatar-stage-img"
                />
                {config.hasSpeechBubble && config.speechText ? (
                  <div className="avatar-preview-bubble">
                    <span>{config.speechText}</span>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="avatar-stage-controls">
              <div className="avatar-segmented" role="group" aria-label="표시 범위">
                {FRAMING_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`avatar-seg-btn ${config.framing === f.id ? "active" : ""}`}
                    aria-pressed={config.framing === f.id}
                    onClick={() => setConfig((prev) => ({ ...prev, framing: f.id }))}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="avatar-stage-actions">
                <button type="button" className="avatar-secondary-btn" onClick={handleRandomAll}>
                  랜덤 생성
                </button>
                <button type="button" className="avatar-secondary-btn" onClick={handleReset}>
                  초기화
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="avatar-modal-footer">
          <div className="avatar-footer-hint">
            <label className="avatar-target-select-row">
              <span>삽입 방식</span>
              <select
                value={replacementTargetId}
                onChange={(event) => onReplacementTargetChange(event.target.value)}
              >
                <option value="">새 캐릭터 추가</option>
                {replacementTargets.map((target) => (
                  <option key={target.id} value={target.id}>
                    {target.label} 수정·교체
                  </option>
                ))}
              </select>
            </label>
            <div className="avatar-footer-sub">
              {replacementTargetId
                ? "기존 위치·크기·말풍선을 유지한 채 AvatarSlot 설정만 깔끔하게 업데이트합니다."
                : "Python DSL에 Base64 없이 선언적 AvatarSlot으로 저장됩니다."}
            </div>
          </div>
          <div className="avatar-footer-actions">
            <button type="button" className="avatar-btn-cancel" onClick={onClose}>
              취소
            </button>
            <button type="button" className="avatar-btn-insert" onClick={handleInsert}>
              {replacementTargetId ? "캐릭터 수정 완료" : "캔버스에 삽입"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
