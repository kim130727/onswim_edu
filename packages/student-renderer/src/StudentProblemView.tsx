import React, { useEffect, useMemo, useState } from "react";
import { AnswerInputPanel } from "./AnswerInputPanel";
import { prepareCanvasRenderer } from "./presentation";
import { RendererCanvas } from "./RendererCanvas";
import { translateStudent } from "./strings";
import type { NormalizedStudentItem, StudentLocale } from "./types";

export interface StudentProblemViewProps {
  item: NormalizedStudentItem;
  value: unknown;
  enabled: boolean;
  locale: StudentLocale;
  onChange: (nextValue: unknown) => void;
  onAnswerSelected?: (nextValue: unknown) => void;
  assetBaseUrl?: string;
  hidePanelInputs?: boolean;
  compact?: boolean;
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
  assetBaseUrl,
  hidePanelInputs = false,
  compact = false,
}) => {
  const preparedRenderer = useMemo(() => prepareCanvasRenderer(item), [item]);
  const [canvasWidth, setCanvasWidth] = useState<number | null>(null);
  const [renderedCanvasFontSize, setRenderedCanvasFontSize] = useState<number | null>(null);

  useEffect(() => {
    setCanvasWidth(null);
    setRenderedCanvasFontSize(null);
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
  const alignedWidthStyle: React.CSSProperties | undefined =
    item.showCanvas && hasRendererElements && canvasWidth
      ? { width: Math.max(canvasWidth, 420), maxWidth: "100%", margin: "0 auto" }
      : undefined;

  const showCanvas = item.showCanvas && hasRendererElements;
  const showPanelInputs = !hidePanelInputs && !item.canvasInputs && !item.canvasSelect;
  const showCredits = Boolean(item.ownerName || item.sourceCredit || item.rightsNote);
  const showWorkspaceCard = showCanvas || showPanelInputs || showCredits;
  const syncedPromptSize = useMemo(() => {
    if (compact || !showCanvas || !renderedCanvasFontSize) return null;
    // Semi-bold (600) prompt reads optically larger than regular (400) canvas text,
    // so scale to ~0.8x within a comfortable [13.5px, 20px] range.
    return Math.round(Math.max(13.5, Math.min(20, renderedCanvasFontSize * 0.8)) * 10) / 10;
  }, [compact, showCanvas, renderedCanvasFontSize]);
  const rootStyle = syncedPromptSize
    ? ({ "--mm-synced-prompt-size": `${syncedPromptSize}px` } as React.CSSProperties)
    : undefined;

  return (
    <div className={`modu-student-problem-view${compact ? " is-compact" : ""}`} style={rootStyle}>
      {headingText && (
        <div className="modu-student-prompt-wrap">
          <div className="modu-student-prompt">
            {headingText}
          </div>
        </div>
      )}

      {showWorkspaceCard && (
        <div className="modu-student-workspace-card">
          {showCanvas && (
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
              maxCanvasHeight={compact ? 210 : undefined}
              onCanvasWidthChange={setCanvasWidth}
              onRenderedFontSizeChange={setRenderedCanvasFontSize}
            />
          )}

          {showPanelInputs && (
            <div style={alignedWidthStyle}>
              <AnswerInputPanel
                item={item}
                value={value}
                enabled={enabled}
                locale={locale}
                onChange={onChange}
                onAnswerSelected={onAnswerSelected}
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
      )}
    </div>
  );
};
