// Lucian UX/UI Prompt #015 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#015
import { useId } from "react";
import { verdictLabels, type ReviewVerdict } from "../api/reviewApi";
import "./ReviewVerdictPicker.css";

export function ReviewVerdictPicker({ value, disabled, onChange }: {
  value: ReviewVerdict | null;
  disabled: boolean;
  onChange: (value: ReviewVerdict) => void;
}) {
  const name = useId();
  return (
    <fieldset className="ux review-verdict-picker" disabled={disabled}>
      <legend>문항 판정</legend>
      <div className="review-verdict-picker-grp" data-selected={value || undefined}>
        {(Object.keys(verdictLabels) as ReviewVerdict[]).map((verdict) => (
          <label className="review-verdict-picker-opt" data-verdict={verdict} key={verdict}>
            <input
              type="radio"
              name={name}
              value={verdict}
              checked={value === verdict}
              onChange={() => onChange(verdict)}
            />
            <span className="review-verdict-picker-dot" aria-hidden="true" />
            <span>{verdictLabels[verdict]}</span>
          </label>
        ))}
        <span className="review-verdict-picker-frame" aria-hidden="true" />
      </div>
    </fieldset>
  );
}
