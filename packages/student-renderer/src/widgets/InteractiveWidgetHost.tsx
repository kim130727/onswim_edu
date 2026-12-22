import React, { Component, Suspense, useCallback, type ReactNode } from "react";
import { asRecord, readNumber } from "../presentation";
import type { RendererElement } from "../types";
import { getInteractiveWidgetDefinition } from "./registry";
import type { InteractiveWidgetSpec, WidgetInteractionState } from "./types";

export interface InteractiveWidgetHostProps {
  element: RendererElement;
  scale: number;
  interactive?: boolean;
  onStateChange?: (elementId: string, state: WidgetInteractionState) => void;
}

function widgetSpecFromElement(element: RendererElement): InteractiveWidgetSpec | null {
  const raw = element.widget ?? asRecord(element.attributes).widget;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const spec = raw as InteractiveWidgetSpec;
  if (typeof spec.kind !== "string" || !spec.kind) return null;
  return spec;
}

class WidgetErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div
          role="status"
          style={{
            width: "100%",
            height: "100%",
            display: "grid",
            placeItems: "center",
            padding: 8,
            fontSize: 12,
            color: "var(--mm-color-text-secondary, #52627a)",
            background: "var(--mm-color-surface-subtle, #f8fafc)",
            border: "1px dashed var(--mm-color-border-subtle, #cbd5e1)",
            borderRadius: 8,
          }}
        >
          교구를 표시할 수 없습니다.
        </div>
      );
    }
    return this.props.children;
  }
}

export const InteractiveWidgetHost: React.FC<InteractiveWidgetHostProps> = ({
  element,
  scale,
  interactive = true,
  onStateChange,
}) => {
  const spec = widgetSpecFromElement(element);
  const elementId = element.id ?? spec?.kind ?? "interactive_widget";

  const handleStateChange = useCallback(
    (state: WidgetInteractionState) => {
      onStateChange?.(elementId, state);
    },
    [elementId, onStateChange],
  );

  if (!spec) return null;

  const definition = getInteractiveWidgetDefinition(spec.kind);
  if (!definition) return null;

  const attributes = asRecord(element.attributes);
  const x = readNumber(attributes.x) ?? 0;
  const y = readNumber(attributes.y) ?? 0;
  const width = Math.max(40, readNumber(attributes.width) ?? 320);
  const height = Math.max(40, readNumber(attributes.height) ?? 240);
  const WidgetComponent = definition.Component;

  return (
    <div
      data-interactive-widget={elementId}
      data-widget-kind={spec.kind}
      data-widget-category={definition.category}
      style={{
        position: "absolute",
        left: x * scale,
        top: y * scale,
        width: width * scale,
        height: height * scale,
        touchAction: "none",
      }}
    >
      <WidgetErrorBoundary>
        <Suspense fallback={null}>
          <WidgetComponent
            key={JSON.stringify([elementId, spec.kind, spec.version, spec.props])}
            width={width}
            height={height}
            rawProps={spec.props}
            interactive={interactive}
            mode={spec.mode}
            evaluation={spec.evaluation}
            onStateChange={onStateChange ? handleStateChange : undefined}
          />
        </Suspense>
      </WidgetErrorBoundary>
    </div>
  );
};
