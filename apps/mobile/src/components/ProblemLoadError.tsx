// Lucian UX/UI Prompt #090 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#090
import { translateStudent, type StudentLocale } from "@modu/student-renderer";

export function ProblemLoadError({ locale, onRetry }: { locale: StudentLocale; onRetry: () => void }) {
  return (
    <div className="ux u090 student-problem-load-error">
      <svg className="u090-plug" viewBox="0 0 220 70" aria-hidden="true">
        <g className="u090-L">
          <path className="u090-cord" d="M-14 54C24 54 40 35 72 35" />
          <path className="u090-pr" d="M100 28h14M100 42h14" />
          <rect className="u090-bd" x="68" y="19" width="34" height="32" rx="8" />
        </g>
        <g className="u090-R">
          <rect className="u090-bd" x="124" y="17" width="38" height="36" rx="9" />
          <path className="u090-hole" d="M124 28h6M124 42h6" />
          <circle className="u090-led" cx="153" cy="25" r="3" />
          <path className="u090-cord" d="M162 35C188 35 194 16 236 16" />
        </g>
      </svg>
      <strong role="alert">{translateStudent(locale, "problemLoadFailed")}</strong>
      <button type="button" className="student-btn primary" onClick={onRetry}>{translateStudent(locale, "retry")}</button>
    </div>
  );
}
