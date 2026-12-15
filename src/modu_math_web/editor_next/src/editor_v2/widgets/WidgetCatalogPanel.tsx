import { useMemo, useState } from "react";
import {
  WIDGET_CATEGORY_LABELS,
  defaultWidgetRegistry,
  type WidgetCategory,
  type WidgetDefinition,
} from "./registry";

const FAVORITES_KEY = "onswim_studio_v2_fav_widgets";

function loadFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export interface WidgetCatalogPanelProps {
  disabled: boolean;
  onInsertWidget: (def: WidgetDefinition) => void;
}

export function WidgetCatalogPanel({ disabled, onInsertWidget }: WidgetCatalogPanelProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WidgetCategory | "all" | "favorites">("all");
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites());

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const items = useMemo(() => {
    const searched = defaultWidgetRegistry.search(query);
    if (category === "all") return searched;
    if (category === "favorites") return searched.filter((w) => favorites.includes(w.id));
    return searched.filter((w) => w.category === category);
  }, [query, category, favorites]);

  return (
    <div data-testid="v2-widget-catalog">
      <div className="v2-field">
        <input
          type="search"
          className="v2-input"
          placeholder="교구 / 도형 검색 (예: 분수, 표, 세로셈)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="v2-row" style={{ flexWrap: "wrap", marginBottom: 10 }}>
        <button
          type="button"
          className={`v2-btn ${category === "all" ? "v2-btn-active" : ""}`}
          style={{ height: 26, fontSize: "0.74rem" }}
          onClick={() => setCategory("all")}
        >
          전체
        </button>
        <button
          type="button"
          className={`v2-btn ${category === "favorites" ? "v2-btn-active" : ""}`}
          style={{ height: 26, fontSize: "0.74rem" }}
          onClick={() => setCategory("favorites")}
        >
          ★ 즐겨찾기
        </button>
        {(Object.keys(WIDGET_CATEGORY_LABELS) as WidgetCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            className={`v2-btn ${category === cat ? "v2-btn-active" : ""}`}
            style={{ height: 26, fontSize: "0.74rem" }}
            onClick={() => setCategory(cat)}
          >
            {WIDGET_CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {disabled ? (
        <div className="v2-alert v2-alert-warn">문항을 먼저 선택하면 교구를 삽입할 수 있습니다.</div>
      ) : null}

      {items.length === 0 ? (
        <div className="v2-empty">검색 결과가 없습니다.</div>
      ) : (
        <div>
          {items.map((def) => {
            const isFav = favorites.includes(def.id);
            return (
              <div
                key={def.id}
                className="v2-list-item"
                style={{ border: "1px solid var(--v2-border)", marginBottom: 6 }}
              >
                <div className="v2-row" style={{ justifyContent: "space-between", width: "100%" }}>
                  <strong style={{ fontSize: "0.82rem" }}>{def.label}</strong>
                  <div className="v2-row">
                    <button
                      type="button"
                      className="v2-btn"
                      style={{ height: 24, padding: "0 6px" }}
                      title="즐겨찾기"
                      onClick={() => toggleFavorite(def.id)}
                    >
                      {isFav ? "★" : "☆"}
                    </button>
                    <button
                      type="button"
                      className="v2-btn v2-btn-primary"
                      style={{ height: 24, padding: "0 8px", fontSize: "0.74rem" }}
                      disabled={disabled}
                      onClick={() => onInsertWidget(def)}
                      data-testid={`v2-insert-${def.id}`}
                    >
                      삽입
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: "0.72rem", color: "var(--v2-text-muted)" }}>
                  {def.description}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
