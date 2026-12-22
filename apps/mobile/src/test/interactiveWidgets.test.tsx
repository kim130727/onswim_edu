import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  angleDegreesAtVertex,
  areVoxelShapesCongruent,
  classifyTriangle,
  computeVoxelProjections,
  createDefaultWidgetSpec,
  evaluateInteractiveWidget,
  getInteractiveWidgetDefinition,
  isInteractiveWidgetKind,
  listInteractiveWidgetDefinitions,
  reflectPoint,
  RendererCanvas,
  summarizeWidgetEvaluations,
  type RendererData,
} from "@modu/student-renderer";

describe("InteractiveWidgetHost & 2D/3D Widgets", () => {
  const protractorRenderer: RendererData = {
    view_box: { width: 640, height: 360, background: "#ffffff" },
    elements: [
      {
        id: "widget_protractor_1",
        type: "interactive_widget",
        attributes: {
          x: 60,
          y: 40,
          width: 480,
          height: 280,
        },
        widget: {
          kind: "protractor_2d",
          version: 1,
          mode: "sandbox",
          props: {
            allowDrawPerpendicular: true,
          },
        },
      },
    ],
  };

  it("mounts protractor_2d widget inside RendererCanvas and supports drawing and resetting", () => {
    render(
      <RendererCanvas
        renderer={protractorRenderer}
        fieldValues={null}
        inputsEnabled={true}
      />,
    );

    expect(screen.getByTestId("protractor-2d-widget")).toBeInTheDocument();
    expect(screen.getByTestId("protractor-tool")).toBeInTheDocument();
    expect(screen.getByTestId("protractor-rotate-handle")).toBeInTheDocument();
    expect(screen.queryByTestId("protractor-drawn-line")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("protractor-draw-btn"));
    expect(screen.getByTestId("protractor-drawn-line")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("protractor-reset-btn"));
    expect(screen.queryByTestId("protractor-drawn-line")).not.toBeInTheDocument();
  });

  it("computes accurate top/front/side projections and height map for voxel stacks", () => {
    // 3-high column at (1,0..2,0), 2-high at (0,0..1,2), 1-high at (2,0,0)
    const proj = computeVoxelProjections(
      [
        [1, 0, 0],
        [1, 1, 0],
        [1, 2, 0],
        [2, 0, 0],
        [0, 0, 2],
        [0, 1, 2],
      ],
      3,
    );

    expect(proj.heights[0][1]).toBe(3);
    expect(proj.heights[0][2]).toBe(1);
    expect(proj.heights[2][0]).toBe(2);
    // Front view top row (y=2) only has col x=1 filled
    expect(proj.front[0]).toEqual([false, true, false]);
    // Front view bottom row (y=0) has all 3 cols filled
    expect(proj.front[2]).toEqual([true, true, true]);
  });

  it("detects 90-degree Y-axis rotational congruence between voxel clusters", () => {
    const base: Array<[number, number, number]> = [
      [0, 0, 0],
      [0, 1, 0],
      [1, 0, 0],
      [0, 0, 1],
    ];
    const rotated90: Array<[number, number, number]> = [
      [0, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ];
    const different: Array<[number, number, number]> = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
      [0, 1, 0],
    ];

    expect(areVoxelShapesCongruent(base, rotated90)).toBe(true);
    expect(areVoxelShapesCongruent(base, different)).toBe(false);
  });

  it("lazy-loads voxel_3d widget with view presets and live projection grids", async () => {
    const voxelRenderer: RendererData = {
      view_box: { width: 640, height: 360 },
      elements: [
        {
          id: "widget_voxel_1",
          type: "interactive_widget",
          attributes: { x: 40, y: 40, width: 420, height: 260 },
          widget: {
            kind: "voxel_3d",
            mode: "sandbox",
            props: {
              baseBlocks: [
                [0, 0, 0],
                [0, 1, 0],
                [1, 0, 0],
              ],
              extraBlocksLimit: 1,
              showViewButtons: true,
              showProjectionGrid: true,
            },
          },
        },
      ],
    };

    render(
      <RendererCanvas
        renderer={voxelRenderer}
        fieldValues={null}
        inputsEnabled={true}
      />,
    );

    expect(await screen.findByTestId("voxel-3d-widget")).toBeInTheDocument();
    expect(screen.getByTestId("voxel-view-top")).toBeInTheDocument();
    expect(screen.getByTestId("voxel-projections-panel")).toBeInTheDocument();
    expect(screen.getByTestId("voxel-projection-위")).toBeInTheDocument();
    expect(screen.getByTestId("voxel-projection-앞")).toBeInTheDocument();
    expect(screen.getByTestId("voxel-projection-옆")).toBeInTheDocument();
  });

  it("lazy-loads solid_3d widget with overlay compare and 1cm^3 unit cube controls", async () => {
    const solidRenderer: RendererData = {
      view_box: { width: 640, height: 360 },
      elements: [
        {
          id: "widget_solid_1",
          type: "interactive_widget",
          attributes: { x: 40, y: 40, width: 460, height: 260 },
          widget: {
            kind: "solid_3d",
            mode: "sandbox",
            props: {
              allowOverlayCompare: true,
              allowUnitCubeFill: true,
            },
          },
        },
      ],
    };

    render(
      <RendererCanvas
        renderer={solidRenderer}
        fieldValues={null}
        inputsEnabled={true}
      />,
    );

    expect(await screen.findByTestId("solid-3d-widget")).toBeInTheDocument();
    const overlayBtn = screen.getByTestId("solid-overlay-btn");
    expect(overlayBtn).toHaveTextContent("겹쳐 비교하기");
    fireEvent.click(overlayBtn);
    expect(overlayBtn).toHaveTextContent("나란히 보기");

    expect(screen.getByTestId("solid-unit-cube-btn")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("solid-reset-btn"));
    expect(overlayBtn).toHaveTextContent("겹쳐 비교하기");
  });

  it("mounts graph_2d widget with wave-break and bar-line overlay toggle", () => {
    const graphRenderer: RendererData = {
      view_box: { width: 640, height: 360 },
      elements: [
        {
          id: "widget_graph_1",
          type: "interactive_widget",
          attributes: { x: 40, y: 30, width: 460, height: 280 },
          widget: {
            kind: "graph_2d",
            mode: "sandbox",
            props: {
              chartType: "line",
              title: "승재의 100m 달리기 기록",
              xAxis: { label: "대회", categories: ["1차", "2차", "3차", "4차"] },
              yAxis: {
                label: "기록",
                unit: "초",
                min: 17,
                max: 20,
                majorStep: 1,
                minorStep: 0.2,
                waveBreak: { from: 0, to: 16.6 },
              },
              series: [
                {
                  id: "run",
                  type: "line",
                  color: "#db2777",
                  values: [19.2, 18.4, 17.8, 17.4],
                  editable: true,
                },
              ],
            },
          },
        },
      ],
    };

    render(
      <RendererCanvas
        renderer={graphRenderer}
        fieldValues={null}
        inputsEnabled={true}
      />,
    );

    expect(screen.getByTestId("graph-2d-widget")).toBeInTheDocument();
    expect(screen.getByTestId("graph-wave-break")).toBeInTheDocument();
    expect(screen.getByTestId("graph-line-0")).toBeInTheDocument();

    const toggleBtn = screen.getByTestId("graph-overlay-toggle");
    expect(screen.queryByTestId("graph-bar-0-0")).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(screen.getByTestId("graph-bar-0-0")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("graph-reset-btn"));
    expect(screen.queryByTestId("graph-bar-0-0")).not.toBeInTheDocument();
  });

  it("exposes all built-in widgets via registry and creates default specs", () => {
    const all = listInteractiveWidgetDefinitions();
    expect(all.map((d) => d.kind)).toEqual([
      "protractor_2d",
      "graph_2d",
      "geometry_2d",
      "voxel_3d",
      "solid_3d",
    ]);
    expect(listInteractiveWidgetDefinitions("geometry").map((d) => d.kind)).toEqual([
      "geometry_2d",
      "voxel_3d",
      "solid_3d",
    ]);
    expect(isInteractiveWidgetKind("protractor_2d")).toBe(true);
    expect(isInteractiveWidgetKind("unknown_widget")).toBe(false);
    expect(getInteractiveWidgetDefinition("unknown_widget")).toBeNull();

    for (const def of all) {
      const spec = createDefaultWidgetSpec(def.kind, 440, 280);
      expect(spec.kind).toBe(def.kind);
      expect(spec.version).toBe(def.version);
      expect(spec.mode).toBe("sandbox");
      expect(spec.props).toBeTruthy();
    }
  });

  it("evaluates graded protractor_2d and graph_2d states and handles counterexamples", () => {
    const protractorSpec = {
      kind: "protractor_2d" as const,
      version: 1,
      mode: "graded" as const,
      evaluation: { requirePerpendicular: true },
    };
    expect(
      evaluateInteractiveWidget(protractorSpec, {
        kind: "protractor_2d",
        version: 1,
        payload: { drawnLines: [{ isPerpendicular: true }] },
      }),
    ).toEqual({ status: "passed" });
    expect(
      evaluateInteractiveWidget(protractorSpec, {
        kind: "protractor_2d",
        version: 1,
        payload: { drawnLines: [{ isPerpendicular: false }] },
      }),
    ).toEqual({ status: "failed", reason: "perpendicular_not_drawn" });

    const angleSpec = {
      kind: "protractor_2d" as const,
      version: 1,
      mode: "graded" as const,
      evaluation: { targetAngleDeg: 37, toleranceDeg: 2 },
    };
    expect(
      evaluateInteractiveWidget(angleSpec, {
        kind: "protractor_2d",
        version: 1,
        payload: { angleDeg: 38.5 },
      }),
    ).toEqual({ status: "passed" });
    expect(
      evaluateInteractiveWidget(angleSpec, {
        kind: "protractor_2d",
        version: 1,
        payload: { angleDeg: 42 },
      }),
    ).toEqual({ status: "failed", reason: "angle_out_of_tolerance" });

    const graphSpec = {
      kind: "graph_2d" as const,
      version: 1,
      mode: "graded" as const,
      evaluation: { targetValues: [19.2, 18.4, 17.8, 17.4], tolerance: 0.1 },
    };
    expect(
      evaluateInteractiveWidget(graphSpec, {
        kind: "graph_2d",
        version: 1,
        payload: { values: [19.2, 18.4, 17.8, 17.4] },
      }),
    ).toEqual({ status: "passed" });
    expect(
      evaluateInteractiveWidget(graphSpec, {
        kind: "graph_2d",
        version: 1,
        payload: { values: [19.2, 18.4, 17.0, 17.4] },
      }),
    ).toEqual({ status: "failed", reason: "value_mismatch" });

    // Counterexamples: sandbox mode & kind mismatch
    expect(
      evaluateInteractiveWidget(
        { kind: "graph_2d", version: 1, mode: "sandbox", evaluation: { targetValues: [1] } },
        { kind: "graph_2d", version: 1, payload: { values: [1] } },
      ),
    ).toEqual({ status: "unevaluated", reason: "not_graded" });
    expect(
      evaluateInteractiveWidget(graphSpec, {
        kind: "protractor_2d",
        version: 1,
        payload: {},
      }),
    ).toEqual({ status: "failed", reason: "widget_kind_mismatch" });
  });

  it("mounts geometry_2d widget presets (triangle, angle, circle, reflection) and evaluates graded rules", () => {
    // Pure math checks
    expect(angleDegreesAtVertex({ x: 10, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 10 })).toBeCloseTo(90, 4);
    expect(
      classifyTriangle({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }),
    ).toEqual({ byAngle: "직각삼각형", bySide: "이등변삼각형" });
    expect(reflectPoint({ x: 30, y: 40 }, "vertical", { x: 100, y: 100 })).toEqual({ x: 170, y: 40 });
    expect(reflectPoint({ x: 30, y: 40 }, "point", { x: 100, y: 100 })).toEqual({ x: 170, y: 160 });

    const geometryRenderer: RendererData = {
      view_box: { width: 640, height: 360 },
      elements: [
        {
          id: "widget_geo_1",
          type: "interactive_widget",
          attributes: { x: 40, y: 30, width: 440, height: 280 },
          widget: {
            kind: "geometry_2d",
            version: 1,
            mode: "sandbox",
            props: { preset: "triangle" },
          },
        },
      ],
    };

    render(
      <RendererCanvas
        renderer={geometryRenderer}
        fieldValues={null}
        inputsEnabled={true}
      />,
    );

    expect(screen.getByTestId("geometry-2d-widget")).toBeInTheDocument();
    expect(screen.getByTestId("geometry-triangle")).toBeInTheDocument();
    expect(screen.getByTestId("geometry-badge")).toHaveTextContent("삼각형");
    expect(screen.getByTestId("geometry-point-A")).toBeInTheDocument();
    expect(screen.getByTestId("geometry-reset-btn")).toBeInTheDocument();

    // Graded evaluation checks (normal + counterexamples)
    const angleSpec = {
      kind: "geometry_2d" as const,
      version: 1,
      mode: "graded" as const,
      evaluation: { targetAngleDeg: 60, toleranceDeg: 2 },
    };
    expect(
      evaluateInteractiveWidget(angleSpec, {
        kind: "geometry_2d",
        version: 1,
        payload: { angleDeg: 61.5 },
      }),
    ).toEqual({ status: "passed" });
    expect(
      evaluateInteractiveWidget(angleSpec, {
        kind: "geometry_2d",
        version: 1,
        payload: { angleDeg: 75 },
      }),
    ).toEqual({ status: "failed", reason: "angle_out_of_tolerance" });

    const triSpec = {
      kind: "geometry_2d" as const,
      version: 1,
      mode: "graded" as const,
      evaluation: { targetTriangleType: "직각삼각형" },
    };
    expect(
      evaluateInteractiveWidget(triSpec, {
        kind: "geometry_2d",
        version: 1,
        payload: { byAngle: "직각삼각형", bySide: "일반삼각형" },
      }),
    ).toEqual({ status: "passed" });
    expect(
      evaluateInteractiveWidget(triSpec, {
        kind: "geometry_2d",
        version: 1,
        payload: { byAngle: "예각삼각형", bySide: "이등변삼각형" },
      }),
    ).toEqual({ status: "failed", reason: "triangle_type_mismatch" });
  });

  it("emits graded widget state and evaluation summary through RendererCanvas", () => {
    const onState = vi.fn();
    const onEval = vi.fn();
    const gradedProtractor: RendererData = {
      view_box: { width: 640, height: 360 },
      elements: [
        {
          id: "graded_protractor",
          type: "interactive_widget",
          attributes: { x: 40, y: 30, width: 440, height: 280 },
          widget: {
            kind: "protractor_2d",
            version: 1,
            mode: "graded",
            props: {
              allowDrawPerpendicular: true,
              showBaseLine: true,
              baseLine: { x1: 60, y1: 200, x2: 380, y2: 200 },
              protractor: { initialX: 220, initialY: 200, initialAngle: 0, radius: 100 },
            },
            evaluation: { requirePerpendicular: true },
          },
        },
      ],
    };

    render(
      <RendererCanvas
        renderer={gradedProtractor}
        fieldValues={null}
        inputsEnabled={true}
        onWidgetStateChange={onState}
        onWidgetEvaluationChange={onEval}
      />,
    );

    expect(onState).toHaveBeenCalled();
    expect(onEval).toHaveBeenLastCalledWith(
      { graded_protractor: { status: "failed", reason: "perpendicular_not_drawn" } },
      { status: "failed", reason: "perpendicular_not_drawn" },
    );

    fireEvent.click(screen.getByTestId("protractor-draw-btn"));
    expect(onEval).toHaveBeenLastCalledWith(
      { graded_protractor: { status: "passed" } },
      { status: "passed" },
    );

    expect(summarizeWidgetEvaluations({})).toEqual({
      status: "unevaluated",
      reason: "no_graded_widgets",
    });
    expect(
      summarizeWidgetEvaluations({
        a: { status: "passed" },
        b: { status: "failed", reason: "value_mismatch" },
      }),
    ).toEqual({ status: "failed", reason: "value_mismatch" });
  });
});
