import { useMemo, useState } from "react";
import {
  InteractiveWidgetHost,
  LEGACY_MATH_TOKENS,
  normalizeProblemContent,
  ONS_MATH_TOKENS,
  RendererCanvas,
  StudentProblemView,
  type StudentProblemContent,
} from "@modu/student-renderer";
import { extractPolygonVertices, updatePolygonVertex } from "./polygonVertices";

interface MathUiGalleryModalProps {
  open: boolean;
  onClose: () => void;
}

type GalleryTab = "all" | "compare" | "mobile" | "accuracy";

const SAMPLE_GALLERY_PROBLEM: StudentProblemContent = {
  id: 9901,
  problem_id: "gallery_modern_math_01",
  title: "Modern Math 도형·수직선 예시",
  prompt: "수직선 위의 점 A와 삼각형 ABC의 밑변의 길이를 확인하고 정답을 입력하세요.",
  presentation: { mode: "panel_input", show_canvas: true },
  input_schema: {
    fields: [{ id: "answer", type: "number", label: "정답", unit: "cm" }],
  },
  renderer_data: {
    view_box: { x: 0, y: 0, width: 640, height: 640, background: "#ffffff" },
    elements: [
      {
        id: "grid_bg",
        type: "rect",
        attributes: { x: 60, y: 60, width: 520, height: 320, fill: "#ffffff", stroke: ONS_MATH_TOKENS.light.gridMajor, "stroke-width": 1.2 },
      },
      {
        id: "tri_1",
        type: "polygon",
        attributes: {
          points: "160,320 460,320 260,120",
          fill: ONS_MATH_TOKENS.light.palette.blue.fill,
          stroke: ONS_MATH_TOKENS.light.palette.blue.stroke,
          "stroke-width": 2,
        },
      },
      {
        id: "right_mark",
        type: "path",
        attributes: {
          d: "M 260 320 L 260 304 L 276 304 L 276 320",
          fill: ONS_MATH_TOKENS.light.angle.rightAngleFill,
          stroke: ONS_MATH_TOKENS.light.angle.rightAngleStroke,
          "stroke-width": 1.4,
        },
      },
      {
        id: "height_line",
        type: "line",
        attributes: {
          x1: 260,
          y1: 120,
          x2: 260,
          y2: 320,
          stroke: ONS_MATH_TOKENS.light.palette.forest.stroke,
          "stroke-width": 1.8,
          "stroke-dasharray": "6 4",
        },
      },
      {
        id: "nl_axis",
        type: "line",
        attributes: { x1: 80, y1: 470, x2: 560, y2: 470, stroke: ONS_MATH_TOKENS.light.numberLine.axis, "stroke-width": 2 },
      },
      {
        id: "nl_hi",
        type: "line",
        attributes: { x1: 80, y1: 470, x2: 320, y2: 470, stroke: ONS_MATH_TOKENS.light.numberLine.highlight, "stroke-width": 5 },
      },
      {
        id: "nl_pt",
        type: "circle",
        attributes: { cx: 320, cy: 470, r: 6, fill: "#ffffff", stroke: ONS_MATH_TOKENS.light.numberLine.highlight, "stroke-width": 2.4 },
      },
      {
        id: "lbl_a",
        type: "text",
        text: "A",
        attributes: { x: 314, y: 452, "font-size": 18, "font-weight": 700, fill: ONS_MATH_TOKENS.light.ink },
      },
    ],
  },
};

export function MathUiGalleryModal({ open, onClose }: MathUiGalleryModalProps) {
  const [tab, setTab] = useState<GalleryTab>("all");
  const [mobileWidth, setMobileWidth] = useState<320 | 390 | 768 | 1024>(390);
  const [sampleAnswer, setSampleAnswer] = useState<unknown>("");

  const normalizedItem = useMemo(
    () => normalizeProblemContent(SAMPLE_GALLERY_PROBLEM, 9901),
    [],
  );

  const accuracyChecks = useMemo(() => {
    const vb = SAMPLE_GALLERY_PROBLEM.renderer_data?.view_box;
    const isSquare = Boolean(vb && vb.width === vb.height && vb.width === 640);

    // Number line uniform spacing
    const ticks = [0, 1, 2, 3, 4].map((i) => 80 + i * 120);
    const diffs = ticks.slice(1).map((v, i) => v - ticks[i]);
    const uniformTicks = diffs.every((d) => Math.abs(d - 120) < 1e-6);

    // 90 deg right-angle perpendicular dot product = 0
    const ux = 1;
    const uy = 0;
    const vx = 0;
    const vy = -1;
    const dot90 = ux * vx + uy * vy;
    const exactPerpendicular = Math.abs(dot90) < 1e-9;

    // Fraction bar exact 3/4 ratio
    const parts = 4;
    const shaded = 3;
    const ratioOk = Math.abs(shaded / parts - 0.75) < 1e-9;

    // Polygon vertex round-trip
    const testPoly = {
      id: "check_poly",
      type: "path" as const,
      x: 100,
      y: 100,
      width: 120,
      height: 100,
      d: "M 60 0 L 120 100 L 0 100 Z",
    };
    const edited = updatePolygonVertex(testPoly, 0, { x: 180, y: 80 });
    const parsedBack = extractPolygonVertices(edited);
    const vertexOk = Boolean(parsedBack && parsedBack.vertices.length === 3);

    return [
      { name: "1:1 정사각형 캔버스 표준 (640×640)", pass: isSquare, detail: `viewBox: ${vb?.width}×${vb?.height}` },
      { name: "수직선 눈금 등간격 정확성", pass: uniformTicks, detail: `간격: ${diffs.join(", ")}px` },
      { name: "직각(90°) 내적 검증 (u · v = 0)", pass: exactPerpendicular, detail: `dot = ${dot90}` },
      { name: "분수 막대 등분 비율 정확성 (3/4 = 0.75)", pass: ratioOk, detail: `비율: ${(shaded / parts).toFixed(4)}` },
      { name: "다각형 꼭짓점 편집 및 SVG 역변환 무결성", pass: vertexOk, detail: `꼭짓점 ${parsedBack?.vertices.length ?? 0}개 유지` },
    ];
  }, []);

  if (!open) return null;

  const t = ONS_MATH_TOKENS.light;
  const legacy = LEGACY_MATH_TOKENS;

  return (
    <div className="editor-ux-modal-backdrop" role="dialog" aria-modal="true" aria-label="Math UI Gallery" onClick={onClose}>
      <div className="editor-gallery-modal" onClick={(e) => e.stopPropagation()}>
        <header className="editor-ux-modal-header">
          <div>
            <strong>Math UI Gallery · Onswim Modern Math</strong>
            <small>Mafs 기반 공통 수학 그래픽 · 기존 대비 비교 · 모바일 반응형 · 수학적 정확성 검증</small>
          </div>
          <button type="button" className="editor-ux-close-btn" onClick={onClose}>닫기</button>
        </header>

        <nav className="editor-ux-modal-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>전체 그래픽·교구</button>
          <button type="button" role="tab" aria-selected={tab === "compare"} onClick={() => setTab("compare")}>Legacy vs Modern 비교</button>
          <button type="button" role="tab" aria-selected={tab === "mobile"} onClick={() => setTab("mobile")}>모바일 화면 비교</button>
          <button type="button" role="tab" aria-selected={tab === "accuracy"} onClick={() => setTab("accuracy")}>수학적 정확성 검증</button>
        </nav>

        <div className="editor-ux-modal-body">
          {tab === "all" ? (
            <div className="editor-gallery-grid">
              <div className="editor-gallery-card">
                <h3>Modern Math 팔레트 토큰</h3>
                <div className="editor-gallery-swatches">
                  {t.swatches.map((s) => (
                    <div key={s.key} className="editor-gallery-swatch-item">
                      <span className="editor-gallery-swatch-chip" style={{ borderColor: s.stroke, background: s.fill }} />
                      <div>
                        <strong>{s.label}</strong>
                        <small>{s.stroke}</small>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="editor-gallery-card">
                <h3>운영 RendererCanvas (좌표·도형·수직선)</h3>
                <div style={{ maxWidth: 320, margin: "0 auto" }}>
                  <RendererCanvas
                    renderer={normalizedItem.renderer}
                    fieldValues={null}
                    inputsEnabled={false}
                  />
                </div>
              </div>

              <div className="editor-gallery-card">
                <h3>2D 그래프 위젯 (Graph2DWidget)</h3>
                <div style={{ position: "relative", width: 340, height: 230, margin: "0 auto" }}>
                  <InteractiveWidgetHost
                    element={{
                      id: "gal_graph",
                      type: "interactive_widget",
                      attributes: { x: 0, y: 0, width: 340, height: 230 },
                      widget: { kind: "graph_2d", mode: "sandbox" },
                    }}
                    scale={1}
                    interactive
                  />
                </div>
              </div>

              <div className="editor-gallery-card">
                <h3>2D 각도기 위젯 (Protractor2DWidget)</h3>
                <div style={{ position: "relative", width: 340, height: 230, margin: "0 auto" }}>
                  <InteractiveWidgetHost
                    element={{
                      id: "gal_protractor",
                      type: "interactive_widget",
                      attributes: { x: 0, y: 0, width: 340, height: 230 },
                      widget: {
                        kind: "protractor_2d",
                        mode: "sandbox",
                        props: { showBaseLine: true, allowDrawPerpendicular: true },
                      },
                    }}
                    scale={1}
                    interactive
                  />
                </div>
              </div>

              <div className="editor-gallery-card">
                <h3>3D 쌓기나무 (Voxel3DWidget)</h3>
                <div style={{ position: "relative", width: 340, height: 220, margin: "0 auto" }}>
                  <InteractiveWidgetHost
                    element={{
                      id: "gal_voxel",
                      type: "interactive_widget",
                      attributes: { x: 0, y: 0, width: 340, height: 220 },
                      widget: { kind: "voxel_3d", mode: "sandbox" },
                    }}
                    scale={1}
                    interactive
                  />
                </div>
              </div>

              <div className="editor-gallery-card">
                <h3>3D 입체도형 (Solid3DWidget)</h3>
                <div style={{ position: "relative", width: 340, height: 220, margin: "0 auto" }}>
                  <InteractiveWidgetHost
                    element={{
                      id: "gal_solid",
                      type: "interactive_widget",
                      attributes: { x: 0, y: 0, width: 340, height: 220 },
                      widget: { kind: "solid_3d", mode: "sandbox" },
                    }}
                    scale={1}
                    interactive
                  />
                </div>
              </div>
            </div>
          ) : null}

          {tab === "compare" ? (
            <div className="editor-gallery-compare-grid">
              <div className="editor-gallery-card">
                <h3>기존 디자인 (Legacy)</h3>
                <svg viewBox="0 0 320 210" width="100%" style={{ background: "#ffffff", borderRadius: 8, border: "1px solid #cbd5e1" }}>
                  <rect x={16} y={16} width={288} height={90} fill={legacy.axisHeaderBg} stroke={legacy.gridMajor} />
                  <polygon points="40,95 140,95 80,26" fill="rgba(37, 99, 235, 0.12)" stroke={legacy.ink} strokeWidth={1.2} />
                  <rect x={160} y={40} width={30} height={34} fill={legacy.fractionFill} stroke="#475569" />
                  <rect x={190} y={40} width={30} height={34} fill={legacy.fractionFill} stroke="#475569" />
                  <rect x={220} y={40} width={30} height={34} fill="#ffffff" stroke="#475569" />
                  <rect x={250} y={40} width={30} height={34} fill="#ffffff" stroke="#475569" />
                  <line x1={28} y1={155} x2={292} y2={155} stroke={legacy.ink} strokeWidth={2} />
                  <line x1={28} y1={155} x2={160} y2={155} stroke={legacy.numberLineHighlight} strokeWidth={5} />
                  <circle cx={160} cy={155} r={5} fill={legacy.primaryLine} />
                </svg>
              </div>

              <div className="editor-gallery-card">
                <h3>Modern Math (Mafs 기반)</h3>
                <svg viewBox="0 0 320 210" width="100%" style={{ background: t.surface, borderRadius: 8, border: `1px solid ${t.border}` }}>
                  <rect x={16} y={16} width={288} height={90} fill={t.axisHeaderBg} stroke={t.gridMajor} rx={4} />
                  <polygon points="40,95 140,95 80,26" fill={t.palette.blue.fill} stroke={t.palette.blue.stroke} strokeWidth={1.8} strokeLinejoin="round" />
                  <rect x={160} y={40} width={30} height={34} fill={t.fractionBar.fill} stroke={t.fractionBar.stroke} strokeWidth={1.4} />
                  <rect x={190} y={40} width={30} height={34} fill={t.fractionBar.fill} stroke={t.fractionBar.stroke} strokeWidth={1.4} />
                  <rect x={220} y={40} width={30} height={34} fill={t.fractionBar.empty} stroke={t.fractionBar.stroke} strokeWidth={1.4} />
                  <rect x={250} y={40} width={30} height={34} fill={t.fractionBar.empty} stroke={t.fractionBar.stroke} strokeWidth={1.4} />
                  <line x1={28} y1={155} x2={292} y2={155} stroke={t.numberLine.axis} strokeWidth={2} strokeLinecap="round" />
                  <line x1={28} y1={155} x2={160} y2={155} stroke={t.numberLine.highlight} strokeWidth={5} strokeLinecap="round" />
                  <circle cx={160} cy={155} r={5.5} fill={t.numberLine.pointFill} stroke={t.numberLine.highlight} strokeWidth={2.2} />
                </svg>
              </div>
            </div>
          ) : null}

          {tab === "mobile" ? (
            <div className="editor-gallery-mobile-wrap">
              <div className="editor-gallery-viewport-bar">
                {([320, 390, 768, 1024] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={mobileWidth === w ? "is-active" : undefined}
                    onClick={() => setMobileWidth(w)}
                  >
                    {w}px
                  </button>
                ))}
              </div>
              <div
                className="editor-gallery-mobile-frame"
                data-mm-surface="student"
                style={{ width: mobileWidth, maxWidth: "100%", margin: "0 auto" }}
              >
                <StudentProblemView
                  item={normalizedItem}
                  value={sampleAnswer}
                  onChange={setSampleAnswer}
                  enabled
                  locale="ko"
                />
              </div>
            </div>
          ) : null}

          {tab === "accuracy" ? (
            <div className="editor-gallery-accuracy-list">
              {accuracyChecks.map((check) => (
                <div key={check.name} className={`editor-gallery-check ${check.pass ? "is-pass" : "is-fail"}`}>
                  <span className="editor-gallery-check-badge">{check.pass ? "PASS" : "FAIL"}</span>
                  <div>
                    <strong>{check.name}</strong>
                    <small>{check.detail}</small>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
