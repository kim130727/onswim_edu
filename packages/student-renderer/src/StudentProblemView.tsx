import React, { useEffect, useMemo, useState } from "react";
import { AnswerInputPanel } from "./AnswerInputPanel";
import { ProblemPromptCard } from "./ProblemPromptCard";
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
  assetBaseUrl,
  hidePanelInputs = false,
  compact = false,
  maxCanvasHeight,
}) => {
  const preparedRenderer = useMemo(() => prepareCanvasRenderer(item), [item]);
  const [canvasWidth, setCanvasWidth] = useState<number | null>(null);
  const [renderedCanvasFontSize, setRenderedCanvasFontSize] = useState<number | null>(null);
  const [canvasContainerWidth, setCanvasContainerWidth] = useState<number | null>(null);

  useEffect(() => {
    setCanvasWidth(null);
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
    // Match prompt and choice typography to rendered canvas body text:
    // compact 14~19.5px on mobile, prominent 20~23px on tablet/desktop.
    const maxPromptSize = canvasContainerWidth && canvasContainerWidth <= 600 ? 19.5 : 23;
    return Math.round(Math.max(14, Math.min(maxPromptSize, renderedCanvasFontSize * 0.96)) * 10) / 10;
  }, [compact, showCanvas, renderedCanvasFontSize, canvasContainerWidth]);
  const rootStyle = syncedPromptSize
    ? ({ "--mm-synced-prompt-size": `${syncedPromptSize}px` } as React.CSSProperties)
    : undefined;

  return (
    <div className={`modu-student-problem-view${compact ? " is-compact" : ""}`} style={rootStyle}>
      {headingText && (
        <ProblemPromptCard text={headingText} locale={locale} compact={compact} />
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
              maxCanvasHeight={maxCanvasHeight ?? (compact ? 210 : undefined)}
              onCanvasWidthChange={setCanvasWidth}
              onRenderedFontSizeChange={(fontSize, containerW) => {
                setRenderedCanvasFontSize(fontSize);
                if (typeof containerW === "number" && containerW > 0) {
                  setCanvasContainerWidth(containerW);
                }
              }}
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
