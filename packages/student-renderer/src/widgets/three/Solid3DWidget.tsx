import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ONS_MATH_TOKENS } from "../../mathTokens";
import { canFill } from "../interactionContracts";
import { normalizeSolid3DProps, type Solid3DItemSpec } from "../types";
import { SolidNetView } from "./SolidNetView";
import {
  addTextbookLighting,
  applyCameraOrbit,
  CAMERA_PRESET_ANGLES,
  createOrthoCamera,
  createOutlinedMesh,
  createSlantedPrismGeometry,
  createTextbookRenderer,
  disposeGroup,
  updateOrthoCameraAspect,
  type CameraPreset,
  type SphericalAngles,
} from "./textbookScene";

export interface Solid3DWidgetProps {
  width: number;
  height: number;
  rawProps?: Record<string, unknown>;
  interactive?: boolean;
}

function buildSolidGeometry(item: Solid3DItemSpec): THREE.BufferGeometry {
  const { w, d, h } = item.dimensions;
  switch (item.shape) {
    case "cube": {
      const s = Math.max(w, d, h);
      return new THREE.BoxGeometry(s, s, s);
    }
    case "cylinder":
      return new THREE.CylinderGeometry(w / 2, w / 2, h, 32);
    case "prism": {
      const sides = Math.max(3, Math.min(12, Math.round(item.baseSides ?? 3)));
      return new THREE.CylinderGeometry(w / 2, w / 2, h, sides);
    }
    case "pyramid": {
      const sides = Math.max(3, Math.min(12, Math.round(item.baseSides ?? 4)));
      return new THREE.ConeGeometry(w / 2, h, sides);
    }
    case "cone":
      return new THREE.ConeGeometry(w / 2, h, 32);
    case "sphere":
      return new THREE.SphereGeometry(w / 2, 24, 16);
    case "slanted_prism":
      return createSlantedPrismGeometry(w, h, d);
    case "cuboid":
    default:
      return new THREE.BoxGeometry(w, h, d);
  }
}

function getVertexPositions(item: Solid3DItemSpec): THREE.Vector3[] {
  const { w, d, h } = item.dimensions;
  const hw = w / 2;
  const hh = (item.shape === "cube" || item.shape === "sphere" ? w : h) / 2;
  const hd = (item.shape === "cube" ? w : d) / 2;

  if (item.shape === "cuboid" || item.shape === "cube") {
    return [
      new THREE.Vector3(-hw, hh, -hd),
      new THREE.Vector3(-hw, hh, hd),
      new THREE.Vector3(hw, hh, hd),
      new THREE.Vector3(hw, hh, -hd),
      new THREE.Vector3(-hw, -hh, -hd),
      new THREE.Vector3(-hw, -hh, hd),
      new THREE.Vector3(hw, -hh, hd),
      new THREE.Vector3(hw, -hh, -hd),
    ];
  }
  if (item.shape === "prism") {
    const sides = Math.max(3, Math.min(12, Math.round(item.baseSides ?? 3)));
    const top: THREE.Vector3[] = [];
    const bottom: THREE.Vector3[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides;
      const x = hw * Math.sin(a);
      const z = hw * Math.cos(a);
      top.push(new THREE.Vector3(x, hh, z));
      bottom.push(new THREE.Vector3(x, -hh, z));
    }
    return [...top, ...bottom];
  }
  if (item.shape === "pyramid") {
    const sides = Math.max(3, Math.min(12, Math.round(item.baseSides ?? 4)));
    const pts: THREE.Vector3[] = [new THREE.Vector3(0, hh, 0)];
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides;
      pts.push(new THREE.Vector3(hw * Math.sin(a), -hh, hw * Math.cos(a)));
    }
    return pts;
  }
  if (item.shape === "cone") {
    return [new THREE.Vector3(0, hh, 0)];
  }
  return [];
}

function createVertexLabelSprite(text: string): THREE.Sprite | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, 64, 64);
  ctx.beginPath();
  ctx.arc(32, 32, 24, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#0f766e";
  ctx.stroke();
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 30px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.slice(0, 2), 32, 33);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.75, 0.75, 1);
  sprite.renderOrder = 20;
  return sprite;
}

export const Solid3DWidget: React.FC<Solid3DWidgetProps> = ({
  rawProps,
  interactive = true,
}) => {
  const spec = useMemo(() => normalizeSolid3DProps(rawProps), [rawProps]);
  const [overlayMode, setOverlayMode] = useState(false);
  const [fillRequested, setUnitCubesOn] = useState(false);
  const [unfoldNetOn, setUnfoldNetOn] = useState(false);
  const fillAvailable = spec.allowUnitCubeFill && canFill(spec.solids);
  const unitCubesOn = fillAvailable && fillRequested;
  const [activePreset, setActivePreset] = useState<CameraPreset>("isometric");
  const [webglReady, setWebglReady] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const rootGroupRef = useRef<THREE.Group | null>(null);
  const anglesRef = useRef<SphericalAngles>({ ...CAMERA_PRESET_ANGLES.isometric });
  const targetAnglesRef = useRef<SphericalAngles | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  const cameraFraming = useMemo(() => {
    const gap = 1.8;
    const widths = spec.solids.map((s) => (s.shape === "cube" ? s.dimensions.w : s.dimensions.w));
    const totalSpanW = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, widths.length - 1) * gap;
    let cursorX = -totalSpanW / 2;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    spec.solids.forEach((s) => {
      const w = s.dimensions.w;
      const h = s.shape === "cube" || s.shape === "sphere" ? w : s.dimensions.h;
      const d =
        s.shape === "cube" ||
        s.shape === "cylinder" ||
        s.shape === "prism" ||
        s.shape === "pyramid" ||
        s.shape === "cone" ||
        s.shape === "sphere"
          ? w
          : s.dimensions.d;
      const ox = s.position?.x ?? 0;
      const oy = s.position?.y ?? 0;
      const oz = s.position?.z ?? 0;
      const baseX = overlayMode ? w / 2 - 1.5 : cursorX + w / 2;
      const baseY = h / 2;
      const baseZ = overlayMode ? d / 2 - 1 : 0;
      const cx = baseX + (overlayMode ? 0 : ox);
      const cy = baseY + (overlayMode ? 0 : oy);
      const cz = baseZ + (overlayMode ? 0 : oz);
      cursorX += w + gap;

      minX = Math.min(minX, cx - w / 2);
      maxX = Math.max(maxX, cx + w / 2);
      minY = Math.min(minY, cy - h / 2);
      maxY = Math.max(maxY, cy + h / 2);
      minZ = Math.min(minZ, cz - d / 2);
      maxZ = Math.max(maxZ, cz + d / 2);
    });

    if (!Number.isFinite(minX)) {
      return { frustumSize: 10, target: new THREE.Vector3(0, 1.5, 0) };
    }

    const spanX = Math.max(2, maxX - minX);
    const spanY = Math.max(2, maxY - minY);
    const spanZ = Math.max(2, maxZ - minZ);
    const diag = Math.hypot(spanX, spanY, spanZ);
    const frustumSize = Math.max(spanY * 1.9, diag * 1.15, 6);
    const target = new THREE.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    return { frustumSize, target };
  }, [spec.solids, overlayMode]);

  const frustumSize = cameraFraming.frustumSize;
  const frustumSizeRef = useRef<number>(frustumSize);
  frustumSizeRef.current = frustumSize;
  const cameraTargetRef = useRef<THREE.Vector3>(cameraFraming.target);
  cameraTargetRef.current = cameraFraming.target;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const w = Math.max(120, container.clientWidth || 360);
    const h = Math.max(120, container.clientHeight || 220);
    const renderer = createTextbookRenderer(canvas, w, h);
    if (!renderer) {
      setWebglReady(false);
      return;
    }

    const scene = new THREE.Scene();
    addTextbookLighting(scene);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    rootGroupRef.current = rootGroup;

    const camera = createOrthoCamera(w, h, frustumSizeRef.current);
    applyCameraOrbit(camera, anglesRef.current, cameraTargetRef.current, 24);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (targetAnglesRef.current) {
        const cur = anglesRef.current;
        const tgt = targetAnglesRef.current;
        cur.yaw += (tgt.yaw - cur.yaw) * 0.18;
        cur.pitch += (tgt.pitch - cur.pitch) * 0.18;
        if (Math.abs(tgt.yaw - cur.yaw) < 0.004 && Math.abs(tgt.pitch - cur.pitch) < 0.004) {
          cur.yaw = tgt.yaw;
          cur.pitch = tgt.pitch;
          targetAnglesRef.current = null;
        }
      }
      updateOrthoCameraAspect(camera, container.clientWidth || w, container.clientHeight || h, frustumSizeRef.current);
      applyCameraOrbit(camera, anglesRef.current, cameraTargetRef.current, 24);
      renderer.render(scene, camera);
    };
    animate();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        const nw = Math.max(120, container.clientWidth || 360);
        const nh = Math.max(120, container.clientHeight || 220);
        renderer.setSize(nw, nh, false);
        updateOrthoCameraAspect(camera, nw, nh, frustumSizeRef.current);
      });
      ro.observe(container);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      disposeGroup(rootGroup);
      renderer.dispose();
      rootGroupRef.current = null;
    };
  }, []);

  // Rebuild solid meshes when solids, overlayMode, or unitCubesOn changes
  useEffect(() => {
    const root = rootGroupRef.current;
    if (!root) return;
    disposeGroup(root);
    root.clear();

    const gap = 1.8;
    const totalW =
      spec.solids.reduce((sum, s) => sum + s.dimensions.w, 0) +
      Math.max(0, spec.solids.length - 1) * gap;
    let cursorX = -totalW / 2;

    spec.solids.forEach((item, idx) => {
      const geom = buildSolidGeometry(item);
      const opacity = overlayMode ? (idx === 0 ? 0.35 : 0.62) : unitCubesOn ? 0.22 : 0.88;
      const meshGroup = createOutlinedMesh(geom, {
        color: item.color ?? ONS_MATH_TOKENS.light.widget3D.solidPrimary,
        opacity,
        edgeColor: ONS_MATH_TOKENS.light.widget3D.edge,
        showHiddenEdges: item.showHiddenEdges !== false,
      });

      const w = item.dimensions.w;
      const h = item.shape === "cube" ? w : item.dimensions.h;
      const d = item.shape === "cube" || item.shape === "cylinder" || item.shape === "prism" ? w : item.dimensions.d;
      const ox = item.position?.x ?? 0;
      const oy = item.position?.y ?? 0;
      const oz = item.position?.z ?? 0;

      if (overlayMode) {
        // Align bottom-left-front corner of all solids for direct height/volume comparison
        meshGroup.position.set(w / 2 - 1.5, h / 2, d / 2 - 1);
      } else {
        meshGroup.position.set(cursorX + w / 2 + ox, h / 2 + oy, oz);
      }
      cursorX += w + gap;

      root.add(meshGroup);

      // Render 3D vertex label sprites (e.g. ㄱ, ㄴ, ㄷ, ㄹ, ㅁ, ㅂ, ㅅ, ㅇ)
      if (item.vertexLabels && item.vertexLabels.length > 0 && !overlayMode) {
        const positions = getVertexPositions(item);
        const count = Math.min(positions.length, item.vertexLabels.length);
        for (let vi = 0; vi < count; vi++) {
          const sprite = createVertexLabelSprite(item.vertexLabels[vi]);
          if (!sprite) continue;
          const pos = positions[vi];
          const dir = pos.clone().normalize();
          sprite.position.copy(meshGroup.position).add(pos).add(dir.multiplyScalar(0.42));
          root.add(sprite);
        }
      }

      // Optional 1cm^3 unit cube fill for cuboids/cubes
      if (unitCubesOn && (item.shape === "cuboid" || item.shape === "cube")) {
        const cols = w, rows = h, deps = d;
        const unitGroup = new THREE.Group();
        const originX = meshGroup.position.x - w / 2 + 0.5;
        const originY = meshGroup.position.y - h / 2 + 0.5;
        const originZ = meshGroup.position.z - d / 2 + 0.5;
        for (let ix = 0; ix < cols; ix++) {
          for (let iy = 0; iy < rows; iy++) {
            for (let iz = 0; iz < deps; iz++) {
              const u = createOutlinedMesh(new THREE.BoxGeometry(0.94, 0.94, 0.94), {
                color: item.color ?? "#7dd3fc",
                opacity: 0.72,
                edgeColor: "#334155",
              });
              u.position.set(originX + ix, originY + iy, originZ + iz);
              unitGroup.add(u);
            }
          }
        }
        root.add(unitGroup);
      }
    });
  }, [spec.solids, overlayMode, unitCubesOn]);

  const handleSelectPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    targetAnglesRef.current = { ...CAMERA_PRESET_ANGLES[preset] };
  };

  const handleReset = () => {
    setOverlayMode(false);
    setUnitCubesOn(false);
    setUnfoldNetOn(false);
    handleSelectPreset("isometric");
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    targetAnglesRef.current = null;
    pointerDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      yaw: anglesRef.current.yaw,
      pitch: anglesRef.current.pitch,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || !pointerDownRef.current) return;
    e.stopPropagation();
    const dx = e.clientX - pointerDownRef.current.x;
    const dy = e.clientY - pointerDownRef.current.y;
    anglesRef.current.yaw = pointerDownRef.current.yaw - dx * 0.01;
    anglesRef.current.pitch = Math.max(
      -Math.PI / 2 + 0.05,
      Math.min(Math.PI / 2 - 0.01, pointerDownRef.current.pitch + dy * 0.01),
    );
  };

  return (
    <div
      ref={containerRef}
      data-testid="solid-3d-widget"
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        borderRadius: 10,
        border: "1px solid #cbd5e1",
        background: "#ffffff",
        overflow: "hidden",
        touchAction: "none",
        userSelect: "none",
      }}
    >
      {webglReady ? (
        <canvas
          ref={canvasRef}
          data-testid="solid-3d-canvas"
          style={{ width: "100%", height: "100%", display: "block", cursor: interactive ? "grab" : "default" }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => {
            pointerDownRef.current = null;
          }}
          onPointerCancel={() => {
            pointerDownRef.current = null;
          }}
        />
      ) : (
        <div
          data-testid="solid-3d-fallback"
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 12,
            color: "#475569",
          }}
        >
          3D 입체도형 ({spec.solids.length}개)
        </div>
      )}

      {unfoldNetOn && <SolidNetView solids={spec.solids} />}

      {/* Top-left view presets */}
      {interactive && (
        <div style={{ position: "absolute", top: 6, left: 6, display: "flex", gap: 3 }}>
          {(
            [
              ["isometric", "입체"],
              ["top", "위"],
              ["front", "앞"],
              ["side", "옆"],
            ] as Array<[CameraPreset, string]>
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleSelectPreset(preset)}
              style={{
                padding: "2px 7px",
                borderRadius: 6,
                border: activePreset === preset ? "1px solid #34785C" : `1px solid ${ONS_MATH_TOKENS.light.border}`,
                background: activePreset === preset ? "#34785C" : ONS_MATH_TOKENS.light.surface,
                color: activePreset === preset ? "#ffffff" : ONS_MATH_TOKENS.light.inkMuted,
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Top-right compare / unit-cube / reset controls */}
      {interactive && (
        <div style={{ position: "absolute", top: 6, right: 6, display: "flex", gap: 4, flexWrap: "wrap" }}>
          {spec.allowOverlayCompare && spec.solids.length >= 2 && (
            <button
              type="button"
              data-testid="solid-overlay-btn"
              onClick={() => setOverlayMode((v) => !v)}
              style={{
                padding: "2px 8px",
                borderRadius: 6,
                border: overlayMode ? "1px solid #7c3aed" : "1px solid #cbd5e1",
                background: overlayMode ? "#ede9fe" : "#ffffff",
                color: overlayMode ? "#6d28d9" : "#334155",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {overlayMode ? "나란히 보기" : "겹쳐 비교하기"}
            </button>
          )}
          {fillAvailable && (
            <button
              type="button"
              data-testid="solid-unit-cube-btn"
              onClick={() => setUnitCubesOn((v) => !v)}
              style={{
                padding: "2px 8px",
                borderRadius: 6,
                border: unitCubesOn ? "1px solid #0284c7" : "1px solid #cbd5e1",
                background: unitCubesOn ? "#e0f2fe" : "#ffffff",
                color: unitCubesOn ? "#0369a1" : "#334155",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              1cm³ 채우기
            </button>
          )}
          {spec.allowUnfoldNet && (
            <button
              type="button"
              data-testid="solid-unfold-net-btn"
              onClick={() => setUnfoldNetOn((v) => !v)}
              style={{
                padding: "2px 8px",
                borderRadius: 6,
                border: unfoldNetOn ? "1px solid #34785C" : "1px solid #cbd5e1",
                background: unfoldNetOn ? "#34785C" : "#ffffff",
                color: unfoldNetOn ? "#ffffff" : "#334155",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {unfoldNetOn ? "입체 보기" : "전개도 보기"}
            </button>
          )}
          <button
            type="button"
            data-testid="solid-reset-btn"
            onClick={handleReset}
            style={{
              padding: "2px 7px",
              borderRadius: 6,
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#334155",
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            초기화
          </button>
        </div>
      )}

      {/* Bottom dimension badges */}
      <div
        style={{
          position: "absolute",
          bottom: 6,
          left: 6,
          right: 6,
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          pointerEvents: "none",
        }}
      >
        {spec.solids.map((s) =>
          s.showDimensions !== false ? (
            <span
              key={s.id}
              style={{
                padding: "2px 7px",
                borderRadius: 6,
                background: "rgba(255,255,255,0.92)",
                border: "1px solid #e2e8f0",
                fontSize: 11,
                fontWeight: 600,
                color: "#1e293b",
              }}
            >
              {s.label ? `${s.label}: ` : ""}
              {s.shape === "cube"
                ? `한 모서리 ${s.dimensions.w} ${s.dimensions.unit ?? "cm"}`
                : s.shape === "sphere"
                  ? `지름 ${s.dimensions.w} ${s.dimensions.unit ?? "cm"}`
                  : s.shape === "cylinder" || s.shape === "cone"
                    ? `지름 ${s.dimensions.w} · 높이 ${s.dimensions.h} ${s.dimensions.unit ?? "cm"}`
                    : s.shape === "prism" || s.shape === "pyramid"
                      ? `${s.baseSides ?? (s.shape === "prism" ? 3 : 4)}각${s.shape === "prism" ? "기둥" : "뿔"} · 밑면 ${s.dimensions.w} · 높이 ${s.dimensions.h} ${s.dimensions.unit ?? "cm"}`
                      : `${s.dimensions.w}×${s.dimensions.d}×${s.dimensions.h} ${s.dimensions.unit ?? "cm"}`}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
};
