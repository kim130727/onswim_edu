import React from "react";
import type { Meta, StoryObj } from "@storybook/react";
import {
  InteractiveWidgetHost,
  LEGACY_MATH_TOKENS,
  ONS_MATH_TOKENS,
  RendererCanvas,
  type RendererData,
} from "@modu/student-renderer";
import "../src/styles.css";

const modernRendererSample: RendererData = {
  view_box: { x: 0, y: 0, width: 640, height: 640, background: "#ffffff" },
  elements: [
    {
      id: "gal_box",
      type: "rect",
      attributes: {
        x: 60,
        y: 60,
        width: 520,
        height: 300,
        fill: "#ffffff",
        stroke: ONS_MATH_TOKENS.light.gridMajor,
        "stroke-width": 1.2,
      },
    },
    {
      id: "gal_tri",
      type: "polygon",
      attributes: {
        points: "150,310 470,310 270,110",
        fill: ONS_MATH_TOKENS.light.palette.blue.fill,
        stroke: ONS_MATH_TOKENS.light.palette.blue.stroke,
        "stroke-width": 2,
      },
    },
    {
      id: "gal_height",
      type: "line",
      attributes: {
        x1: 270,
        y1: 110,
        x2: 270,
        y2: 310,
        stroke: ONS_MATH_TOKENS.light.palette.forest.stroke,
        "stroke-width": 1.8,
        "stroke-dasharray": "6 4",
      },
    },
    {
      id: "gal_nl",
      type: "line",
      attributes: {
        x1: 80,
        y1: 470,
        x2: 560,
        y2: 470,
        stroke: ONS_MATH_TOKENS.light.numberLine.axis,
        "stroke-width": 2,
      },
    },
    {
      id: "gal_nl_hi",
      type: "line",
      attributes: {
        x1: 80,
        y1: 470,
        x2: 320,
        y2: 470,
        stroke: ONS_MATH_TOKENS.light.numberLine.highlight,
        "stroke-width": 5,
      },
    },
  ],
};

export default {
  id: "math-ui-gallery",
  title: "디자인/Math UI Gallery",
} satisfies Meta;

export const ModernTokensAndGeometry: StoryObj = {
  render: () => (
    <div style={{ display: "grid", gap: 16, maxWidth: 680 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {ONS_MATH_TOKENS.light.swatches.map((s) => (
          <div
            key={s.key}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 10px",
              borderRadius: 8,
              border: "1px solid #dfe5e0",
              background: "#ffffff",
            }}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: 4,
                border: `2px solid ${s.stroke}`,
                background: s.fill,
              }}
            />
            <span style={{ fontSize: 13, fontWeight: 600 }}>{s.label}</span>
          </div>
        ))}
      </div>
      <RendererCanvas renderer={modernRendererSample} fieldValues={null} inputsEnabled={false} />
    </div>
  ),
};

export const LegacyVsModernComparison: StoryObj = {
  render: () => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
      <div style={{ padding: 12, borderRadius: 12, border: "1px solid #cbd5e1", background: "#ffffff" }}>
        <h4 style={{ margin: "0 0 8px" }}>Legacy Palette</h4>
        <svg viewBox="0 0 300 180" width="100%">
          <rect x={12} y={12} width={276} height={80} fill={LEGACY_MATH_TOKENS.axisHeaderBg} stroke={LEGACY_MATH_TOKENS.gridMajor} />
          <polygon points="40,80 140,80 80,22" fill="rgba(37, 99, 235, 0.12)" stroke={LEGACY_MATH_TOKENS.ink} strokeWidth={1.2} />
          <line x1={24} y1={136} x2={276} y2={136} stroke={LEGACY_MATH_TOKENS.ink} strokeWidth={2} />
          <line x1={24} y1={136} x2={150} y2={136} stroke={LEGACY_MATH_TOKENS.numberLineHighlight} strokeWidth={5} />
          <circle cx={150} cy={136} r={5} fill={LEGACY_MATH_TOKENS.primaryLine} />
        </svg>
      </div>
      <div style={{ padding: 12, borderRadius: 12, border: "1px solid #cbd5e1", background: "#ffffff" }}>
        <h4 style={{ margin: "0 0 8px" }}>Modern Math (Mafs-inspired)</h4>
        <svg viewBox="0 0 300 180" width="100%">
          <rect x={12} y={12} width={276} height={80} fill={ONS_MATH_TOKENS.light.axisHeaderBg} stroke={ONS_MATH_TOKENS.light.gridMajor} rx={4} />
          <polygon
            points="40,80 140,80 80,22"
            fill={ONS_MATH_TOKENS.light.palette.blue.fill}
            stroke={ONS_MATH_TOKENS.light.palette.blue.stroke}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <line x1={24} y1={136} x2={276} y2={136} stroke={ONS_MATH_TOKENS.light.numberLine.axis} strokeWidth={2} strokeLinecap="round" />
          <line x1={24} y1={136} x2={150} y2={136} stroke={ONS_MATH_TOKENS.light.numberLine.highlight} strokeWidth={5} strokeLinecap="round" />
          <circle cx={150} cy={136} r={5.5} fill="#ffffff" stroke={ONS_MATH_TOKENS.light.numberLine.highlight} strokeWidth={2.2} />
        </svg>
      </div>
    </div>
  ),
};

export const ModernInteractiveWidgets: StoryObj = {
  render: () => (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
      <div style={{ position: "relative", width: 340, height: 240 }}>
        <InteractiveWidgetHost
          element={{
            id: "story_graph",
            type: "interactive_widget",
            attributes: { x: 0, y: 0, width: 340, height: 240 },
            widget: { kind: "graph_2d", mode: "sandbox" },
          }}
          scale={1}
          interactive
        />
      </div>
      <div style={{ position: "relative", width: 340, height: 240 }}>
        <InteractiveWidgetHost
          element={{
            id: "story_protractor",
            type: "interactive_widget",
            attributes: { x: 0, y: 0, width: 340, height: 240 },
            widget: { kind: "protractor_2d", mode: "sandbox", props: { showBaseLine: true, allowDrawPerpendicular: true } },
          }}
          scale={1}
          interactive
        />
      </div>
    </div>
  ),
};
