import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  getMathTokens,
  InteractiveWidgetHost,
  LEGACY_MATH_TOKENS,
  ONS_MATH_TOKENS,
} from "@modu/student-renderer";

describe("ONS_MATH_TOKENS & Modern Math Widgets", () => {
  it("provides light and dark semantic math tokens without breaking legacy reference snapshot", () => {
    expect(getMathTokens("light")).toBe(ONS_MATH_TOKENS.light);
    expect(getMathTokens("dark")).toBe(ONS_MATH_TOKENS.dark);
    expect(ONS_MATH_TOKENS.light.palette.forest.stroke).toBe("#2C7A63");
    expect(ONS_MATH_TOKENS.light.palette.blue.stroke).toBe("#2F6FED");
    expect(ONS_MATH_TOKENS.light.swatches.length).toBeGreaterThanOrEqual(6);
    expect(LEGACY_MATH_TOKENS.axisHeaderBg).toBe("#d1fae5");
  });

  it("renders Graph2DWidget via InteractiveWidgetHost with Modern Math defaults and honors custom series colors", () => {
    render(
      <InteractiveWidgetHost
        element={{
          id: "w_graph_test",
          type: "interactive_widget",
          attributes: { x: 0, y: 0, width: 340, height: 240 },
          widget: {
            kind: "graph_2d",
            mode: "sandbox",
            props: {
              chartType: "line",
              xAxis: { label: "회차", categories: ["1회", "2회"] },
              yAxis: { label: "점수", min: 0, max: 10, majorStep: 5, minorStep: 1 },
              series: [{ id: "s1", type: "line", color: "#123456", values: [4, 8] }],
            },
          },
        }}
        scale={1}
        interactive
      />,
    );
    const widget = screen.getByTestId("graph-2d-widget");
    expect(widget).toBeInTheDocument();
    const poly = screen.getByTestId("graph-line-0");
    expect(poly).toHaveAttribute("stroke", "#123456");
  });

  it("renders Protractor2DWidget via InteractiveWidgetHost with Modern Math tokens", () => {
    render(
      <InteractiveWidgetHost
        element={{
          id: "w_protractor_test",
          type: "interactive_widget",
          attributes: { x: 0, y: 0, width: 360, height: 240 },
          widget: {
            kind: "protractor_2d",
            mode: "sandbox",
            props: { showBaseLine: true, allowDrawPerpendicular: true },
          },
        }}
        scale={1}
        interactive
      />,
    );
    expect(screen.getByTestId("protractor-2d-widget")).toBeInTheDocument();
    expect(screen.getByTestId("protractor-draw-btn")).toBeInTheDocument();
  });
});
