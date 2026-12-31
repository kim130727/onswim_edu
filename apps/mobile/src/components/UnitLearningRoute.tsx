import { useRef, type KeyboardEvent } from "react";
import "./UnitLearningRoute.css";

export interface UnitRouteStop {
  id: string;
  title: string;
  count: string;
}

const DOODLE_TONE_COUNT = 6;

/** Clean Open Doodles inspired hand-drawn math illustrations (original inline SVG). */
function UnitDoodleArt({ variant }: { variant: number }) {
  switch (variant % DOODLE_TONE_COUNT) {
    case 0: // Pencil & sparkle
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M14 49L20 35L43 12C45.5 9.5 49.5 9.5 52 12C54.5 14.5 54.5 18.5 52 21L29 44L14 49Z" fill="#fde68a" stroke="#18221f" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M38 17L47 26" stroke="#18221f" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M14 49L22 46L17 41L14 49Z" fill="#18221f" />
          <path d="M17 12V22M12 17H22" stroke="#10b981" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 1: // Open math notebook
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M10 19C16 16 25 16 32 20C39 16 48 16 54 19V47C48 44 39 44 32 48C25 44 16 44 10 47V19Z" fill="#ffffff" stroke="#18221f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M32 20V48" stroke="#18221f" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M15 26H26M15 32H25M15 38H23" stroke="#3b82f6" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M38 26H49M38 32H47M38 38H44" stroke="#60a5fa" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 2: // Lightbulb idea
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M22 36C18 32 17 24 21 18C26 11 38 11 43 18C47 24 46 32 42 36C40 38 39 41 39 44H25C25 41 24 38 22 36Z" fill="#fcd34d" stroke="#18221f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M26 49H38M28 53H36" stroke="#18221f" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M32 8V5M13 15L10 12M51 15L54 12" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 3: // Set square & ruler
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M13 50V14L50 50H13Z" fill="#c7d2fe" stroke="#18221f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M21 42V29L34 42H21Z" fill="#ffffff" stroke="#18221f" strokeWidth="2.1" strokeLinejoin="round" />
          <path d="M13 24H18M13 32H18M13 40H18M25 50V45M35 50V45" stroke="#4f46e5" strokeWidth="2.1" strokeLinecap="round" />
        </svg>
      );
    case 4: // Paper plane
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M10 30L52 13L38 49L28 36L10 30Z" fill="#fed7aa" stroke="#18221f" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M52 13L28 36L29 48L35 42" stroke="#18221f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 45C16 49 21 48 23 44" stroke="#f97316" strokeWidth="2.4" strokeDasharray="3 4" strokeLinecap="round" />
        </svg>
      );
    default: // Star trophy badge
      return (
        <svg className="unit-doodle-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M32 11L37.5 23.5L51 25L41 34L43.8 47.5L32 40.5L20.2 47.5L23 34L13 25L26.5 23.5L32 11Z" fill="#99f6e4" stroke="#18221f" strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="51" cy="14" r="3" fill="#fde68a" stroke="#18221f" strokeWidth="1.8" />
          <circle cx="14" cy="46" r="2.5" fill="#93c5fd" stroke="#18221f" strokeWidth="1.8" />
        </svg>
      );
  }
}

export function UnitLearningRoute({ stops, instructions, emptyLabel, onSelect }: {
  stops: UnitRouteStop[];
  instructions: string;
  markerLabel?: string;
  emptyLabel: string;
  onSelect: (id: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
    const buttons = Array.from(gridRef.current?.querySelectorAll<HTMLButtonElement>("[data-unit-stop]") ?? []);
    const index = buttons.indexOf(event.currentTarget);
    const next = event.key === "ArrowDown" || event.key === "ArrowRight"
      ? Math.min(buttons.length - 1, index + 1)
      : event.key === "ArrowUp" || event.key === "ArrowLeft"
        ? Math.max(0, index - 1)
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? buttons.length - 1
            : null;
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  }

  return (
    <div className="unit-route" ref={gridRef}>
      {stops.length ? (
        <>
          {instructions && <p className="unit-route-instructions">{instructions}</p>}
          <div className="unit-doodle-grid">
            {stops.map((stop, idx) => (
              <button
                key={stop.id}
                type="button"
                className="unit-doodle-card"
                data-unit-stop={stop.id}
                data-doodle-tone={idx % DOODLE_TONE_COUNT}
                onClick={() => onSelect(stop.id)}
                onKeyDown={moveFocus}
              >
                <span className="unit-doodle-icon-box" aria-hidden="true">
                  <UnitDoodleArt variant={idx} />
                </span>
                <span className="unit-doodle-body">
                  <span className="unit-doodle-meta">
                    <span className="unit-doodle-step">STEP {String(idx + 1).padStart(2, "0")}</span>
                    <span className="unit-doodle-count">{stop.count}</span>
                  </span>
                  <strong className="unit-doodle-title">{stop.title}</strong>
                </span>
                <span className="unit-doodle-arrow" aria-hidden="true">
                  <svg viewBox="0 0 16 16" fill="none">
                    <path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="student-empty">{emptyLabel}</p>
      )}
    </div>
  );
}
