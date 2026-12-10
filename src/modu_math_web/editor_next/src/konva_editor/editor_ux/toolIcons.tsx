export type ToolIconKind =
  | "select"
  | "pan"
  | "line"
  | "arrow"
  | "rect"
  | "circle"
  | "triangle"
  | "text"
  | "math"
  | "snap";

export function DockIcon({ kind }: { kind: ToolIconKind }) {
  switch (kind) {
    case "select":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4.5 3.5 15 10l-4.8 1.2L8.5 16Z" />
        </svg>
      );
    case "pan":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7 10V5.5a1 1 0 0 1 2 0V9m0-4a1 1 0 0 1 2 0v4m0-3.5a1 1 0 0 1 2 0V10m0-2.5a1 1 0 0 1 2 0v4.8a4.5 4.5 0 0 1-4.5 4.5H9.5A4.5 4.5 0 0 1 5 12.3V9.5a1 1 0 0 1 2 0Z" />
        </svg>
      );
    case "line":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <line x1="4" y1="16" x2="16" y2="4" />
          <circle cx="4" cy="16" r="1.5" />
          <circle cx="16" cy="4" r="1.5" />
        </svg>
      );
    case "arrow":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <line x1="4" y1="16" x2="15.5" y2="4.5" />
          <path d="M10 4.5h5.5V10" />
        </svg>
      );
    case "rect":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <rect x="4" y="5" width="12" height="10" rx="1.5" />
        </svg>
      );
    case "circle":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="6" />
        </svg>
      );
    case "triangle":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 4 16.5 16h-13Z" />
        </svg>
      );
    case "text":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4.5 5.5h11M10 5.5v9.5M7.5 15h5" />
        </svg>
      );
    case "math":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M4 13h3l2 3 3-11h4" />
        </svg>
      );
    case "snap":
      return (
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M6 4v5a4 4 0 0 0 8 0V4" />
          <path d="M4.5 4h3M12.5 4h3" />
        </svg>
      );
  }
}
