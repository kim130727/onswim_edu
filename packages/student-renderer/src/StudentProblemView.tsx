import React, { useEffect, useMemo, useState } from "react";
import { AnswerInputPanel } from "./AnswerInputPanel";
import { ProblemPromptCard } from "./ProblemPromptCard";
import { prepareCanvasRenderer } from "./presentation";
import { RendererCanvas } from "./RendererCanvas";
import { translateStudent } from "./strings";
import type { NormalizedStudentItem, StudentLocale } from "./types";
import type { WidgetEvaluationResult, WidgetInteractionState } from "./widgets/types";

export interface StudentProblemViewProps {
  item: NormalizedStudentItem;
  value: unknown;
  enabled: boolean;
  locale: StudentLocale;
  onChange: (nextValue: unknown) => void;
  onAnswerSelected?: (nextValue: unknown) => void;
  onWidgetStateChange?: (elementId: string, state: WidgetInteractionState) => void;
  onWidgetEvaluationChange?: (
    results: Record<string, WidgetEvaluationResult>,
    summary: WidgetEvaluationResult,
  ) => void;
  assetBaseUrl?: string;
  hidePanelInputs?: boolean;
  compact?: boolean;
  maxCanvasHeight?: number;
}

/**
 * Unified student problem view shared across:
 * 1. Django `/student/` web app
 * 2. Capacitor mobile app (Android/iOS)
 * 3. Konva editor `앱처럼 풀어보기` preview
 */
export const StudentProblemView: React.FC<StudentProblemViewProps> = ({
  item,
  value,
  enabled,
  locale,
  onChange,
  onAnswerSelected,
  onWidgetStateChange,
  onWidgetEvaluationChange,
  assetBaseUrl,
  hidePanelInputs = false,
  compact = false,
  maxCanvasHeight,
}) => {
  const preparedRenderer = useMemo(() => prepareCanvasRenderer(item), [item]);
  const [renderedCanvasFontSize, setRenderedCanvasFontSize] = useState<number | null>(null);
  const [canvasContainerWidth, setCanvasContainerWidth] = useState<number | null>(null);

  useEffect(() => {
    setRenderedCanvasFontSize(null);
    setCanvasContainerWidth(null);
  }, [item.id, item.revision]);

  const fieldValues = useMemo(() => {
    if (!item.canvasInputs) return null;
    return Array.from({ length: item.fields.length }, (_, i) => {
      if (item.fields.length === 1) {
        return value !== null && value !== undefined ? String(value) : "";
      }
      return Array.isArray(value) && i < value.length && value[i] != null
        ? String(value[i])
        : "";
    });
  }, [item.canvasInputs, item.fields.length, value]);

  const selectedChoices = useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (entry !== null && entry !== undefined && String(entry) !== "") {
          set.add(String(entry));
        }
      }
    } else if (value !== null && value !== undefined && String(value) !== "") {
      set.add(String(value));
    }
    return set;
  }, [value]);

  const handleCanvasChoiceTap = (choiceValue: string) => {
    if (!enabled) return;
    if (item.canvasSelectMulti) {
      const next = new Set(selectedChoices);
      if (next.has(choiceValue)) {
        next.delete(choiceValue);
      } else {
        next.add(choiceValue);
      }
      onChange(next.size === 0 ? null : Array.from(next));
    } else {
      (onAnswerSelected ?? onChange)(choiceValue);
    }
  };

  const hasRendererElements =
    Array.isArray(preparedRenderer.elements) && preparedRenderer.elements.length > 0;
  const headingText = item.prompt || item.title;

  const showPrompt = Boolean(headingText);
  const showCanvas = item.showCanvas && hasRendererElements;
  const showPanelInputs = !hidePanelInputs && !item.canvasInputs && !item.canvasSelect;
  const showCredits = Boolean(item.ownerName || item.sourceCredit || item.rightsNote);
  const syncedPromptSize = useMemo(() => {
    if (compact || !showCanvas || !renderedCanvasFontSize) return null;
    // Scale prompt and choice typography proportionally with the canvas area:
    // mobile (<=440px): 15~21px, tablet (441~540px): 18~26px, desktop (>540px): 20~30px.
    const w = canvasContainerWidth ?? 390;
    const minPromptSize = w <= 440 ? 15 : w <= 540 ? 18 : 20;
    const maxPromptSize = w <= 440 ? 21 : w <= 540 ? 26 : 30;
    const proportionalTarget = Math.max(renderedCanvasFontSize * 0.92, w * 0.044);
    return Math.round(Math.max(minPromptSize, Math.min(maxPromptSize, proportionalTarget)) * 10) / 10;
  }, [compact, showCanvas, renderedCanvasFontSize, canvasContainerWidth]);
  const rootStyle = syncedPromptSize
    ? ({ "--mm-synced-prompt-size": `${syncedPromptSize}px` } as React.CSSProperties)
    : undefined;

  const layoutClassNames = [
    "modu-student-layout",
    showPrompt ? "has-prompt" : "no-prompt",
    showCanvas ? "has-canvas" : "no-canvas",
    showPanelInputs ? "has-answer" : "no-answer",
    showCredits ? "has-credits" : "no-credits",
  ].join(" ");

  return (
    <div className={`modu-student-problem-view${compact ? " is-compact" : ""}`} style={rootStyle}>
      <div className={layoutClassNames}>
        {showPrompt && (
          <div className="modu-student-area-prompt" data-area-id="prompt_area">
            <ProblemPromptCard text={headingText} locale={locale} compact={compact} />
          </div>
        )}

        {showCanvas && (
          <div className="modu-student-area-canvas modu-student-workspace-card" data-area-id="canvas_area">
            <RendererCanvas
              key={`${item.id}:${item.revision}`}
              renderer={preparedRenderer}
              fieldValues={fieldValues}
              fields={item.fields}
              locale={locale}
              inputsEnabled={enabled}
              onFieldsChanged={(nextValues, selected) => {
                const update = selected ? onAnswerSelected ?? onChange : onChange;
                update(nextValues.length === 1 ? nextValues[0] : nextValues);
              }}
              canvasChoices={item.canvasSelect ? item.canvasChoices : []}
              selectedChoices={selectedChoices}
              onChoiceTap={item.canvasSelect ? handleCanvasChoiceTap : undefined}
              assetBaseUrl={assetBaseUrl}
              maxCanvasHeight={maxCanvasHeight ?? (compact ? 210 : undefined)}
              onRenderedFontSizeChange={(fontSize, containerW) => {
                setRenderedCanvasFontSize(fontSize);
                if (typeof containerW === "number" && containerW > 0) {
                  setCanvasContainerWidth(containerW);
                }
              }}
              onWidgetStateChange={onWidgetStateChange}
              onWidgetEvaluationChange={onWidgetEvaluationChange}
            />
          </div>
        )}

        {showPanelInputs && (
          <div className="modu-student-area-answer modu-student-workspace-card" data-area-id="answer_area">
            <AnswerInputPanel
              item={item}
              value={value}
              enabled={enabled}
              locale={locale}
              onChange={onChange}
              onAnswerSelected={onAnswerSelected}
              onWidgetStateChange={onWidgetStateChange}
            />
          </div>
        )}

        {showCredits && (
          <div className="modu-student-credits">
            {item.ownerName && (
              <span>
                {translateStudent(locale, "author")}: {item.ownerName}
              </span>
            )}
            {item.sourceCredit && (
              <span>
                {translateStudent(locale, "source")}: {item.sourceCredit}
              </span>
            )}
            {item.rightsNote && <span>{item.rightsNote}</span>}
          </div>
        )}
      </div>
    </div>
  );
};
