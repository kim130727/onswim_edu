import type { EditorShape } from "../../types/editorShape";
import { validateShape, type ValidationIssue } from "../core/commands";

export type WidgetCategory =
  | "basic"
  | "number"
  | "fraction"
  | "geometry"
  | "table"
  | "interactive";

export const WIDGET_CATEGORY_LABELS: Record<WidgetCategory, string> = {
  basic: "기본 요소",
  number: "수와 연산",
  fraction: "분수와 소수",
  geometry: "도형과 측정",
  table: "표와 그래프",
  interactive: "인터랙티브 교구",
};

export interface WidgetCreateOptions {
  x?: number;
  y?: number;
  idSeed?: string;
}

export interface WidgetDefinition {
  id: string;
  shapeType: EditorShape["type"];
  label: string;
  category: WidgetCategory;
  description: string;
  keywords: string[];
  create: (opts?: WidgetCreateOptions) => EditorShape[];
  validate?: (shape: EditorShape) => ValidationIssue[];
}

function makeId(prefix: string, seed?: string): string {
  const suffix = seed || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}_${suffix}`;
}

export const BUILTIN_WIDGETS: WidgetDefinition[] = [
  {
    id: "text",
    shapeType: "text",
    label: "텍스트 상자",
    category: "basic",
    description: "지문·설명·수식 인라인 텍스트",
    keywords: ["글자", "텍스트", "text", "지문"],
    create: (o) => [
      {
        id: makeId("text", o?.idSeed),
        type: "text",
        x: o?.x ?? 120,
        y: o?.y ?? 120,
        text: "텍스트를 입력하세요",
        fontSize: 22,
        fill: "#1c241e",
        width: 220,
        height: 40,
        align: "left",
        sourceKind: "text_box",
      },
    ],
  },
  {
    id: "math",
    shapeType: "math",
    label: "수식 (LaTeX)",
    category: "basic",
    description: "LaTeX 수식 블록",
    keywords: ["수식", "latex", "math", "기호"],
    create: (o) => [
      {
        id: makeId("math", o?.idSeed),
        type: "math",
        x: o?.x ?? 160,
        y: o?.y ?? 160,
        latex: "a + b = c",
        fontSize: 26,
        width: 140,
        height: 44,
        color: "#1c241e",
      },
    ],
  },
  {
    id: "rect",
    shapeType: "rect",
    label: "사각형",
    category: "geometry",
    description: "기본 사각형 도형",
    keywords: ["사각형", "네모", "rect", "box"],
    create: (o) => [
      {
        id: makeId("rect", o?.idSeed),
        type: "rect",
        x: o?.x ?? 180,
        y: o?.y ?? 180,
        width: 120,
        height: 80,
        fill: "#e6f2ec",
        stroke: "#2b6b4f",
        strokeWidth: 2,
      },
    ],
  },
  {
    id: "circle",
    shapeType: "circle",
    label: "원",
    category: "geometry",
    description: "기본 원 도형",
    keywords: ["원", "동그라미", "circle"],
    create: (o) => [
      {
        id: makeId("circle", o?.idSeed),
        type: "circle",
        x: o?.x ?? 240,
        y: o?.y ?? 240,
        radius: 48,
        fill: "#e6f2ec",
        stroke: "#2b6b4f",
        strokeWidth: 2,
      },
    ],
  },
  {
    id: "line",
    shapeType: "line",
    label: "선분",
    category: "geometry",
    description: "직선 선분",
    keywords: ["선", "선분", "line"],
    create: (o) => [
      {
        id: makeId("line", o?.idSeed),
        type: "line",
        x: o?.x ?? 140,
        y: o?.y ?? 260,
        points: [0, 0, 180, 0],
        stroke: "#1c241e",
        strokeWidth: 2.5,
      },
    ],
  },
  {
    id: "connector_arrow",
    shapeType: "connector",
    label: "화살표 연결선",
    category: "geometry",
    description: "끝점 화살표가 있는 연결선",
    keywords: ["화살표", "연결선", "arrow", "connector"],
    create: (o) => [
      {
        id: makeId("conn", o?.idSeed),
        type: "connector",
        kind: "straight",
        x: o?.x ?? 140,
        y: o?.y ?? 220,
        start: { x: 0, y: 0 },
        end: { x: 160, y: 0 },
        arrowStart: false,
        arrowEnd: true,
        stroke: "#2b6b4f",
        strokeWidth: 2.5,
      },
    ],
  },
  {
    id: "proper_fraction",
    shapeType: "math",
    label: "진분수",
    category: "fraction",
    description: "분자/분모 기본 진분수",
    keywords: ["분수", "진분수", "fraction"],
    create: (o) => [
      {
        id: makeId("frac", o?.idSeed),
        type: "math",
        x: o?.x ?? 220,
        y: o?.y ?? 200,
        latex: "\\frac{1}{2}",
        fontSize: 28,
        width: 56,
        height: 68,
        color: "#1c241e",
      },
    ],
  },
  {
    id: "mixed_fraction",
    shapeType: "math",
    label: "대분수",
    category: "fraction",
    description: "자연수 + 진분수 대분수",
    keywords: ["대분수", "분수", "mixed"],
    create: (o) => [
      {
        id: makeId("mfrac", o?.idSeed),
        type: "math",
        x: o?.x ?? 220,
        y: o?.y ?? 200,
        latex: "1\\frac{2}{3}",
        fontSize: 28,
        width: 82,
        height: 68,
        color: "#1c241e",
      },
    ],
  },
  {
    id: "vertical_arithmetic",
    shapeType: "text",
    label: "세로셈 (덧셈)",
    category: "number",
    description: "세로셈 기본 템플릿(피연산자·가로선·답칸)",
    keywords: ["세로셈", "덧셈", "뺄셈", "연산"],
    create: (o) => {
      const bx = o?.x ?? 220;
      const by = o?.y ?? 160;
      const seed = o?.idSeed || Date.now().toString(36);
      return [
        {
          id: makeId("va_top", seed),
          type: "text",
          x: bx + 28,
          y: by,
          text: "24",
          fontSize: 28,
          width: 72,
          height: 36,
          align: "right",
          fill: "#1c241e",
        },
        {
          id: makeId("va_op", seed),
          type: "text",
          x: bx,
          y: by + 38,
          text: "+",
          fontSize: 28,
          width: 28,
          height: 36,
          align: "center",
          fill: "#1c241e",
        },
        {
          id: makeId("va_bot", seed),
          type: "text",
          x: bx + 28,
          y: by + 38,
          text: "15",
          fontSize: 28,
          width: 72,
          height: 36,
          align: "right",
          fill: "#1c241e",
        },
        {
          id: makeId("va_bar", seed),
          type: "line",
          x: bx,
          y: by + 80,
          points: [0, 0, 106, 0],
          stroke: "#1c241e",
          strokeWidth: 2.5,
        },
      ];
    },
  },
  {
    id: "base_ten_100",
    shapeType: "baseTenBlock",
    label: "수 모형 (백 모형)",
    category: "number",
    description: "10×10 백 모형 블록",
    keywords: ["수모형", "백모형", "블록", "base10"],
    create: (o) => [
      {
        id: makeId("b100", o?.idSeed),
        type: "baseTenBlock",
        kind: "hundred",
        x: o?.x ?? 180,
        y: o?.y ?? 180,
        width: 100,
        height: 100,
        depth: 12,
        fill: "#d7eee2",
        stroke: "#2b6b4f",
        strokeWidth: 1.5,
      },
    ],
  },
  {
    id: "base_ten_10",
    shapeType: "baseTenBlock",
    label: "수 모형 (십 모형)",
    category: "number",
    description: "1×10 십 모형 막대",
    keywords: ["수모형", "십모형", "막대"],
    create: (o) => [
      {
        id: makeId("b10", o?.idSeed),
        type: "baseTenBlock",
        kind: "ten",
        x: o?.x ?? 200,
        y: o?.y ?? 180,
        width: 18,
        height: 100,
        depth: 10,
        fill: "#dceaf7",
        stroke: "#2d5f8b",
        strokeWidth: 1.5,
      },
    ],
  },
  {
    id: "base_ten_1",
    shapeType: "baseTenBlock",
    label: "수 모형 (일 모형)",
    category: "number",
    description: "1×1 낱개 모형",
    keywords: ["수모형", "일모형", "낱개"],
    create: (o) => [
      {
        id: makeId("b1", o?.idSeed),
        type: "baseTenBlock",
        kind: "one",
        x: o?.x ?? 220,
        y: o?.y ?? 200,
        width: 20,
        height: 20,
        depth: 8,
        fill: "#fbe6c5",
        stroke: "#9a6318",
        strokeWidth: 1.5,
      },
    ],
  },
  {
    id: "table_2x2",
    shapeType: "table",
    label: "표 (2×2)",
    category: "table",
    description: "2행 2열 기본 표",
    keywords: ["표", "table", "자료"],
    create: (o) => [
      {
        id: makeId("tbl", o?.idSeed),
        type: "table",
        x: o?.x ?? 140,
        y: o?.y ?? 160,
        columnWidths: [140, 140],
        rowHeights: [44, 44],
        cells: [
          { row: 0, col: 0, text: "항목", fill: "#eef5f1", align: "center", fontSize: 18, color: "#1c241e" },
          { row: 0, col: 1, text: "값", fill: "#eef5f1", align: "center", fontSize: 18, color: "#1c241e" },
          { row: 1, col: 0, text: "가", align: "center", fontSize: 18, color: "#1c241e" },
          { row: 1, col: 1, text: "10", align: "center", fontSize: 18, color: "#1c241e" },
        ],
        stroke: "#2b6b4f",
        strokeWidth: 1.5,
      },
    ],
  },
  {
    id: "widget_graph_2d",
    shapeType: "interactiveWidget",
    label: "2D 그래프 교구",
    category: "interactive",
    description: "꺾은선/막대 그래프 인터랙티브 위젯",
    keywords: ["그래프", "막대", "꺾은선", "graph"],
    create: (o) => [
      {
        id: makeId("wgraph", o?.idSeed),
        type: "interactiveWidget",
        x: o?.x ?? 80,
        y: o?.y ?? 100,
        width: 440,
        height: 300,
        widget: {
          kind: "graph_2d",
          props: {
            title: "그래프",
            chartType: "bar",
            yAxis: { min: 0, max: 10, majorStep: 2 },
            categories: ["가", "나", "다"],
            series: [{ name: "수량", values: [4, 7, 5] }],
          },
        },
      },
    ],
  },
  {
    id: "widget_protractor_2d",
    shapeType: "interactiveWidget",
    label: "각도기 교구",
    category: "interactive",
    description: "2D 인터랙티브 각도기",
    keywords: ["각도기", "각도", "protractor"],
    create: (o) => [
      {
        id: makeId("wprot", o?.idSeed),
        type: "interactiveWidget",
        x: o?.x ?? 120,
        y: o?.y ?? 140,
        width: 360,
        height: 240,
        widget: {
          kind: "protractor_2d",
          props: {
            protractor: { radius: 110, initialAngle: 45 },
            showBaseLine: true,
          },
        },
      },
    ],
  },
  {
    id: "widget_voxel_3d",
    shapeType: "interactiveWidget",
    label: "쌓기나무 3D",
    category: "interactive",
    description: "3D 복셀 쌓기나무 교구",
    keywords: ["쌓기나무", "복셀", "3d", "voxel"],
    create: (o) => [
      {
        id: makeId("wvoxel", o?.idSeed),
        type: "interactiveWidget",
        x: o?.x ?? 110,
        y: o?.y ?? 100,
        width: 380,
        height: 320,
        widget: {
          kind: "voxel_3d",
          props: {
            gridCols: 3,
            gridRows: 3,
            maxLayers: 3,
            initialBlocks: [
              { x: 0, y: 0, z: 0 },
              { x: 1, y: 0, z: 0 },
              { x: 0, y: 0, z: 1 },
            ],
            cameraPreset: "isometric",
            showViewButtons: true,
          },
        },
      },
    ],
  },
  {
    id: "widget_solid_3d",
    shapeType: "interactiveWidget",
    label: "입체도형 3D",
    category: "interactive",
    description: "직육면체·원기둥·각기둥 3D 교구",
    keywords: ["입체도형", "직육면체", "원기둥", "solid"],
    create: (o) => [
      {
        id: makeId("wsolid", o?.idSeed),
        type: "interactiveWidget",
        x: o?.x ?? 110,
        y: o?.y ?? 100,
        width: 380,
        height: 320,
        widget: {
          kind: "solid_3d",
          props: {
            solids: [
              {
                id: "solid_1",
                shape: "cuboid",
                dimensions: { w: 4, d: 3, h: 2 },
                position: { x: 0, y: 0, z: 0 },
              },
            ],
          },
        },
      },
    ],
  },
];

export class WidgetRegistry {
  private readonly defs = new Map<string, WidgetDefinition>();

  constructor(initial: WidgetDefinition[] = BUILTIN_WIDGETS) {
    for (const def of initial) {
      this.register(def);
    }
  }

  register(def: WidgetDefinition): void {
    this.defs.set(def.id, def);
  }

  get(id: string): WidgetDefinition | undefined {
    return this.defs.get(id);
  }

  list(category?: WidgetCategory): WidgetDefinition[] {
    const all = [...this.defs.values()];
    return category ? all.filter((d) => d.category === category) : all;
  }

  search(query: string): WidgetDefinition[] {
    const q = query.trim().toLowerCase();
    if (!q) return this.list();
    return this.list().filter(
      (d) =>
        d.label.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.keywords.some((k) => k.toLowerCase().includes(q)),
    );
  }

  validate(shape: EditorShape): ValidationIssue[] {
    const base = validateShape(shape);
    const matching = [...this.defs.values()].find((d) => d.shapeType === shape.type && d.validate);
    return matching?.validate ? [...base, ...matching.validate(shape)] : base;
  }
}

export const defaultWidgetRegistry = new WidgetRegistry();
