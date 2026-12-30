import React, { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_PEEPS_CONFIG,
  ILLUSTRATION_CATALOG,
  PEEPS_ACCESSORY_OPTIONS,
  PEEPS_CLOTHING_PALETTES,
  PEEPS_FACE_OPTIONS,
  PEEPS_HEAD_OPTIONS,
  PEEPS_SKIN_PALETTES,
  encodePeepsUri,
  generateRandomPeepsConfig,
  normalizePeepsConfig,
  renderOpenPeepsDataUri,
  resolveIllustrationStaticUrl,
  type IllustrationCatalogItem,
  type OpenPeepsConfig,
} from "./openPeepsRenderer";

export interface AvatarInsertPayload {
  uri: string;
  defaultWidth: number;
  defaultHeight: number;
  label: string;
  hasSpeechBubble?: boolean;
  speechText?: string;
  bubblePosition?: "top-right" | "top-left" | "right";
}

interface KidAvatarMakerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertAvatar: (payload: AvatarInsertPayload) => void;
  replacementTargets: { id: string; label: string }[];
  replacementTargetId: string;
  onReplacementTargetChange: (id: string) => void;
  initialConfig?: OpenPeepsConfig;
}

type StudioTab = "head" | "face" | "accessories" | "color" | "speech" | "illustrations";

const NAV_ITEMS: { id: StudioTab; label: string }[] = [
  { id: "head", label: "머리" },
  { id: "face", label: "표정" },
  { id: "accessories", label: "안경" },
  { id: "color", label: "색상" },
  { id: "speech", label: "말풍선" },
  { id: "illustrations", label: "라인아트 소품" },
];

export const KidAvatarMakerModal: React.FC<KidAvatarMakerModalProps> = ({
  isOpen,
  onClose,
  onInsertAvatar,
  replacementTargets,
  replacementTargetId,
  onReplacementTargetChange,
  initialConfig,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>("head");
  const [headFilter, setHeadFilter] = useState<"all" | "boy" | "girl">("all");
  const [illusQuery, setIllusQuery] = useState("");
  const [config, setConfig] = useState<OpenPeepsConfig>(() => normalizePeepsConfig(initialConfig));
  const [selectedIllus, setSelectedIllus] = useState<IllustrationCatalogItem>(ILLUSTRATION_CATALOG[0]);

  useEffect(() => {
    if (!isOpen) return;
    setConfig(normalizePeepsConfig(initialConfig));
    if (initialConfig) {
      setActiveTab("head");
    }
  }, [isOpen, initialConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  const previewSrc = useMemo(() => {
    if (activeTab === "illustrations") {
      return resolveIllustrationStaticUrl(selectedIllus.uri);
    }
    return renderOpenPeepsDataUri(config);
  }, [activeTab, config, selectedIllus]);

  const encodedUri = useMemo(() => {
    if (activeTab === "illustrations") return selectedIllus.uri;
    return encodePeepsUri(config);
  }, [activeTab, config, selectedIllus]);

  const filteredHeads = useMemo(() => {
    if (headFilter === "all") return PEEPS_HEAD_OPTIONS;
    return PEEPS_HEAD_OPTIONS.filter((item) => item.group === headFilter || item.group === "unisex");
  }, [headFilter]);

  const filteredIllustrations = useMemo(() => {
    const q = illusQuery.trim().toLowerCase();
    if (!q) return ILLUSTRATION_CATALOG;
    return ILLUSTRATION_CATALOG.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [illusQuery]);

  if (!isOpen) return null;

  const isReplacing = Boolean(replacementTargetId && activeTab !== "illustrations");

  const handleConfirm = () => {
    if (activeTab === "illustrations") {
      onInsertAvatar({
        uri: selectedIllus.uri,
        defaultWidth: selectedIllus.width,
        defaultHeight: selectedIllus.height,
        label: selectedIllus.label,
      });
    } else {
      onInsertAvatar({
        uri: encodePeepsUri(config),
        defaultWidth: 150,
        defaultHeight: 170,
        label: "Open Peeps 캐릭터",
        hasSpeechBubble: config.hasSpeechBubble,
        speechText: config.speechText,
        bubblePosition: config.bubblePosition,
      });
    }
    onClose();
  };

  return (
    <div
      className="avatar-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Open Peeps 캐릭터 및 라인아트 스튜디오"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="avatar-modal-container">
        <div className="avatar-modal-header">
          <div className="avatar-modal-title">
            <span className="avatar-brand-mark">OP</span>
            <div>
              <h2>캐릭터 &amp; 라인아트 스튜디오</h2>
              <span className="avatar-modal-badge">Open Peeps CC0 · 시맨틱 URI 저장</span>
            </div>
          </div>
          <button type="button" className="avatar-modal-close" onClick={onClose} aria-label="닫기">
            ×
          </button>
        </div>

        <div className="avatar-modal-body">
          <nav className="avatar-nav-rail" aria-label="부위 선택">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`avatar-nav-item ${activeTab === item.id ? "active" : ""}`}
                onClick={() => setActiveTab(item.id)}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="avatar-picker-pane">
            <div className="avatar-picker-header">
              <div className="avatar-picker-title-row">
                <h3>{NAV_ITEMS.find((n) => n.id === activeTab)?.label}</h3>
                {activeTab !== "illustrations" && (
                  <div className="avatar-picker-tools">
                    <button
                      type="button"
                      className="avatar-ghost-btn"
                      onClick={() => setConfig((prev) => generateRandomPeepsConfig(prev))}
                    >
                      랜덤 조합
                    </button>
                    <button
                      type="button"
                      className="avatar-ghost-btn"
                      onClick={() => setConfig({ ...DEFAULT_PEEPS_CONFIG })}
                    >
                      초기화
                    </button>
                  </div>
                )}
              </div>
              {activeTab === "head" && (
                <div className="avatar-filter-pills">
                  {(["all", "boy", "girl"] as const).map((group) => (
                    <button
                      key={group}
                      type="button"
                      className={`avatar-pill-btn ${headFilter === group ? "active" : ""}`}
                      onClick={() => setHeadFilter(group)}
                    >
                      {group === "all" ? "전체" : group === "boy" ? "남학생" : "여학생"}
                    </button>
                  ))}
                </div>
              )}
              {activeTab === "illustrations" && (
                <div style={{ marginTop: 8 }}>
                  <input
                    type="search"
                    value={illusQuery}
                    onChange={(e) => setIllusQuery(e.target.value)}
                    placeholder={`소품 검색 (총 ${ILLUSTRATION_CATALOG.length}종: 딸기, 시계, 저울, 주사위...)`}
                    style={{ width: "100%", padding: "7px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                  />
                </div>
              )}
            </div>

            <div className="avatar-picker-scroll">
              {activeTab === "head" && (
                <div className="avatar-part-grid">
                  {filteredHeads.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`avatar-part-tile ${config.head === opt.id ? "selected" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, head: opt.id }))}
                    >
                      <div className="avatar-part-thumb">
                        <img
                          src={renderOpenPeepsDataUri({ ...config, head: opt.id })}
                          alt={opt.label}
                          loading="lazy"
                        />
                      </div>
                      <span className="avatar-part-name">{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {activeTab === "face" && (
                <div className="avatar-part-grid">
                  {PEEPS_FACE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`avatar-part-tile ${config.face === opt.id ? "selected" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, face: opt.id }))}
                    >
                      <div className="avatar-part-thumb">
                        <img
                          src={renderOpenPeepsDataUri({ ...config, face: opt.id })}
                          alt={opt.label}
                          loading="lazy"
                        />
                      </div>
                      <span className="avatar-part-name">{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {activeTab === "accessories" && (
                <div className="avatar-part-grid">
                  {PEEPS_ACCESSORY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`avatar-part-tile ${config.accessories === opt.id ? "selected" : ""}`}
                      onClick={() => setConfig((prev) => ({ ...prev, accessories: opt.id }))}
                    >
                      <div className="avatar-part-thumb">
                        <img
                          src={renderOpenPeepsDataUri({ ...config, accessories: opt.id })}
                          alt={opt.label}
                          loading="lazy"
                        />
                      </div>
                      <span className="avatar-part-name">{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {activeTab === "color" && (
                <div className="avatar-skin-panel">
                  <div className="avatar-field-label">옷 포인트 컬러 (기본: 흑백 라인아트)</div>
                  <div className="avatar-swatch-strip">
                    {PEEPS_CLOTHING_PALETTES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        className={`avatar-dot-swatch ${config.clothingColor === sw.id ? "active" : ""}`}
                        style={{ backgroundColor: sw.hex, border: "1px solid #cbd5e1" }}
                        onClick={() => setConfig((prev) => ({ ...prev, clothingColor: sw.id }))}
                      />
                    ))}
                  </div>
                  <div className="avatar-field-label" style={{ marginTop: 18 }}>
                    피부 톤 (기본: 흑백 순백)
                  </div>
                  <div className="avatar-swatch-strip">
                    {PEEPS_SKIN_PALETTES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        className={`avatar-dot-swatch ${config.skinColor === sw.id ? "active" : ""}`}
                        style={{ backgroundColor: sw.hex, border: "1px solid #cbd5e1" }}
                        onClick={() => setConfig((prev) => ({ ...prev, skinColor: sw.id }))}
                      />
                    ))}
                  </div>
                  <div className="avatar-field-label" style={{ marginTop: 18 }}>
                    좌우 방향
                  </div>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(config.flip)}
                      onChange={(e) => setConfig((prev) => ({ ...prev, flip: e.target.checked }))}
                    />
                    캐릭터 좌우 반전
                  </label>
                </div>
              )}

              {activeTab === "speech" && (
                <div className="avatar-skin-panel">
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(config.hasSpeechBubble)}
                      onChange={(e) => setConfig((prev) => ({ ...prev, hasSpeechBubble: e.target.checked }))}
                    />
                    말풍선 함께 삽입
                  </label>
                  {config.hasSpeechBubble && (
                    <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                      <textarea
                        rows={3}
                        placeholder="예: □ 이하인 두 자리 수는 모두 8개야."
                        value={config.speechText || ""}
                        onChange={(e) => setConfig((prev) => ({ ...prev, speechText: e.target.value }))}
                        style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14 }}
                      />
                      <div className="avatar-filter-pills">
                        {(["top-right", "right", "top-left"] as const).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            className={`avatar-pill-btn ${config.bubblePosition === pos ? "active" : ""}`}
                            onClick={() => setConfig((prev) => ({ ...prev, bubblePosition: pos }))}
                          >
                            {pos === "top-right" ? "오른쪽 위" : pos === "right" ? "오른쪽" : "왼쪽 위"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === "illustrations" && (
                <div className="avatar-part-grid is-tall">
                  {filteredIllustrations.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`avatar-part-tile ${selectedIllus.id === item.id ? "selected" : ""}`}
                      onClick={() => setSelectedIllus(item)}
                    >
                      <div className="avatar-part-thumb">
                        <img src={resolveIllustrationStaticUrl(item.uri)} alt={item.label} loading="lazy" />
                      </div>
                      <span className="avatar-part-name">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="avatar-preview-pane" style={{ width: 260, padding: 16, borderLeft: "1px solid #e2e8f0", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 8 }}>미리보기</div>
              <div
                style={{
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 12,
                  height: 220,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 12,
                }}
              >
                <img
                  src={previewSrc}
                  alt="미리보기"
                  style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                />
              </div>
              <div
                style={{
                  marginTop: 8,
                  fontSize: 11,
                  color: "#475569",
                  background: "#f8fafc",
                  padding: "6px 8px",
                  borderRadius: 6,
                  wordBreak: "break-all",
                  fontFamily: "monospace",
                }}
              >
                {encodedUri}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {activeTab !== "illustrations" && replacementTargets.length > 0 && (
                <select
                  value={replacementTargetId}
                  onChange={(e) => onReplacementTargetChange(e.target.value)}
                  style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}
                >
                  <option value="">새 캐릭터로 삽입</option>
                  {replacementTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} 교체
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={handleConfirm}
                style={{
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "none",
                  background: "#0f766e",
                  color: "#ffffff",
                  fontWeight: 600,
                  cursor: "pointer",
                  fontSize: 14,
                }}
              >
                {isReplacing ? "선택한 캐릭터 교체" : activeTab === "illustrations" ? "라인아트 소품 삽입" : "캐릭터 삽입"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
