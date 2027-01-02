import React, { useState } from "react";
import "./CanvasDigitInput.css";
import { AnswerPanelBlocks, collectClaimedFieldIndices } from "./AnswerPanelBlocks";
import { hasInlineMath, InlineMathText } from "./inlineMath";
import { MathKeypad } from "./MathKeypad";
import { PanelChoiceGroup } from "./PanelChoiceGroup";
import { translateStudent } from "./strings";
import type { NormalizedStudentItem, StudentLocale } from "./types";
import type { WidgetInteractionState } from "./widgets/types";

export interface AnswerInputPanelProps {
  item: NormalizedStudentItem;
  value: unknown;
  enabled: boolean;
  locale: StudentLocale;
  onChange: (nextValue: unknown) => void;
  onAnswerSelected?: (nextValue: unknown) => void;
  onWidgetStateChange?: (elementId: string, state: WidgetInteractionState) => void;
}

export function togglePanelChoice(value: unknown, token: string) {
  const selected = Array.isArray(value) ? value : [];
  return selected.some(entry => String(entry) === token)
    ? selected.filter(entry => String(entry) !== token)
    : [...selected, token];
}

export function AnswerInputPanel(props: AnswerInputPanelProps) {
  return <AnswerFields key={`${props.item.id}:${props.item.revision}`} {...props} />;
}

function AnswerFields({ item, value, enabled, locale, onChange, onAnswerSelected, onWidgetStateChange }: AnswerInputPanelProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const values = item.fields.length > 1 && Array.isArray(value) ? value : [value ?? ""];
  const activeField = enabled && activeIndex !== null ? item.fields[activeIndex] : undefined;

  const updateField = (index: number, nextVal: string, selected = false) => {
    const update = selected ? onAnswerSelected ?? onChange : onChange;
    update(item.fields.length === 1
      ? nextVal
      : item.fields.map((_, i) => i === index ? nextVal : values[i] ?? ""));
  };

  const allInputFields = item.fields.length > 1 && item.fields.every((f) => f.choices.length === 0);
  const claimedFieldIndices = collectClaimedFieldIndices(item.panelBlocks);
  const hasSubPrompts = item.fields.some((f) => Boolean(f.label && f.label.trim().length >= 6));
  const explicitCols =
    typeof item.panelLayout?.columns === "number" &&
    item.panelLayout.columns >= 1 &&
    item.panelLayout.columns <= 5
      ? item.panelLayout.columns
      : null;

  const fields = (
    <div
      className="modu-answer-panel modu-keypad-subject"
      style={
        allInputFields
          ? explicitCols
            ? { display: "grid", gridTemplateColumns: `repeat(${explicitCols}, minmax(0, 1fr))`, gap: "12px 16px", alignItems: "end" }
            : hasSubPrompts
              ? { display: "flex", flexDirection: "column", gap: "14px", alignItems: "stretch" }
              : { display: "flex", flexDirection: "row", flexWrap: "wrap", gap: "10px 18px", alignItems: "flex-end" }
          : undefined
      }
    >
      {item.panelBlocks.length > 0 && (
        <div style={{ gridColumn: "1 / -1", width: "100%" }}>
          <AnswerPanelBlocks
            blocks={item.panelBlocks}
            interactive={enabled}
            values={values}
            activeFieldIndex={activeIndex}
            onFieldChange={(idx, nextVal) => updateField(idx, nextVal)}
            onFocusField={(idx) => setActiveIndex(idx)}
            onWidgetStateChange={onWidgetStateChange}
          />
        </div>
      )}
      {item.fields.map((field, index) => {
        if (claimedFieldIndices.has(index)) return null;
        const defaultLabel = translateStudent(locale, "answer", { number: index + 1 });
        const label = field.label || defaultLabel;
        const fieldUnit = field.unit !== undefined ? field.unit : item.unit;
        const current = String(values[index] ?? "");
        const open = enabled && activeIndex === index;
        const kind = field.maxLength !== null ? "digit" : field.type;
        const symbol = kind === "comparison_operator" || kind === "operator";
        const math = ["digit", "integer", "number", "decimal", "fraction", "expression"].includes(kind);

        const computeInputWidth = (): number => {
          if (symbol) return 84;
          if (field.maxLength !== null) {
            const digits = Math.max(1, field.maxLength);
            return Math.min(280, Math.max(110, digits * 24 + 80));
          }
          if (field.displayLength != null && field.displayLength > 0) {
            return math
              ? Math.min(320, Math.max(130, field.displayLength * 22 + 72))
              : Math.min(420, Math.max(160, field.displayLength * 24 + 88));
          }
          return math ? 200 : 320;
        };
        const inputWidth = computeInputWidth();
        const placeholderText =
          inputWidth < 170
            ? locale === "ko"
              ? "답"
              : "..."
            : translateStudent(locale, "write");

        const showFieldLabel = item.fields.length > 1 || Boolean(field.label?.trim());

        return (
          <div key={`${field.id}-${index}`} className="modu-answer-field">
            {showFieldLabel && (
              <label htmlFor={field.choices.length ? undefined : `modu-panel-input-${item.id}-${index}`}>
                <InlineMathText text={label} />
              </label>
            )}
            {field.choices.length > 0 ? (
              <PanelChoiceGroup
                choices={field.choices}
                fieldIndex={index}
                multi={field.type === "multi_choice"}
                columns={item.panelLayout?.columns}
                selectedValues={
                  field.type === "multi_choice"
                    ? (Array.isArray(value) ? value.map(String) : [])
                    : current ? [current] : []
                }
                enabled={enabled}
                ariaLabel={showFieldLabel ? undefined : label}
                onSelect={(choiceValue) => {
                  if (field.type === "multi_choice") {
                    onChange(togglePanelChoice(value, choiceValue));
                  } else {
                    updateField(index, choiceValue, true);
                  }
                }}
              />
            ) : (
              <>
                <div className="modu-answer-input-row">
                  {symbol ? (
                    <div
                      className={`ux u406 u406-b u406-panel${current ? " is-fill" : ""}`}
                      style={{ flex: "0 1 auto", width: inputWidth }}
                    >
                      <button type="button" className="modu-answer-input u406-in is-multi"
                        id={`modu-panel-input-${item.id}-${index}`}
                        aria-label={showFieldLabel ? undefined : label}
                        disabled={!enabled} aria-expanded={open}
                        style={{ textAlign: "center" }}
                        onClick={() => setActiveIndex(open ? null : index)}>
                        {current || placeholderText}
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`ux u406 u406-b u406-panel${current ? " is-fill" : ""}${current && hasInlineMath(current) ? " has-math-box" : ""}`}
                      style={{ flex: "0 1 auto", width: "100%", maxWidth: inputWidth, position: "relative" }}
                    >
                      <input
                        id={`modu-panel-input-${item.id}-${index}`}
                        className={`modu-answer-input u406-in is-multi${current && hasInlineMath(current) ? " has-math-overlay" : ""}`}
                        data-testid={`assignment-answer-${index}`}
                        data-keypad-open={open && enabled}
                        aria-label={showFieldLabel ? undefined : label}
                        type="text"
                        inputMode={math ? "none" : "text"}
                        disabled={!enabled}
                        value={current}
                        placeholder={placeholderText}
                        style={{
                          textAlign: math && inputWidth <= 180 ? "center" : "left",
                        }}
                        onFocus={() => setActiveIndex(math ? index : null)}
                        onClick={() => { if (math) setActiveIndex(index); }}
                        onKeyDown={(event) => { if (event.key === "Escape") setActiveIndex(null); }}
                        onChange={(event) => {
                          const next = event.target.value;
                          updateField(index, field.maxLength === null ? next : next.replace(/[^0-9]/g, "").slice(0, field.maxLength));
                        }}
                      />
                      {current && hasInlineMath(current) && (
                        <span
                          className="mm-input-math-overlay"
                          aria-hidden="true"
                          style={{
                            justifyContent: math && inputWidth <= 180 ? "center" : "flex-start",
                          }}
                        >
                          <InlineMathText text={current} />
                        </span>
                      )}
                    </div>
                  )}
                  {fieldUnit && (
                    <span className="modu-answer-unit">
                      <InlineMathText text={fieldUnit} />
                    </span>
                  )}
                  {!math && !symbol && (
                    <button type="button" className="modu-keypad-action"
                      aria-label={translateStudent(locale, "keypad")} aria-expanded={open} disabled={!enabled}
                      style={{ flex: "0 0 auto" }}
                      onClick={() => setActiveIndex(open ? null : index)}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
                        <path d="M7 9H7.01M11 9H11.01M15 9H15.01M7 12.5H7.01M11 12.5H11.01M15 12.5H15.01M8.5 16H15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="modu-keypad-layout">
      {fields}
      {activeIndex !== null && activeField && !activeField.choices.length && (
        <MathKeypad
          key={activeIndex}
          locale={locale}
          label={translateStudent(locale, "answer", { number: activeIndex + 1 })}
          kind={activeField.maxLength !== null ? "digit" : activeField.type}
          value={String(values[activeIndex] ?? "")}
          maxLength={activeField.maxLength}
          onClose={() => setActiveIndex(null)}
          onChange={(next) => {
            const symbol = activeField.type === "comparison_operator" || activeField.type === "operator";
            updateField(activeIndex, next, symbol);
            if (symbol) setActiveIndex(null);
          }}
        />
      )}
    </div>
  );
}
