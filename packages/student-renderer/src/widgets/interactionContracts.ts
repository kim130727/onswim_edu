import type { Geometry2DPointSpec, Geometry2DPreset, ProtractorLineSpec, Solid3DItemSpec, Voxel3DWidgetProps } from "./types";
import type { VoxelCoord } from "./three/voxelMath";

export function movePoint(preset: Geometry2DPreset, points: Geometry2DPointSpec[], id: string, to: {x:number; y:number}) {
  const index = points.findIndex(p => p.id === id);
  if (index < 0 || points[index].draggable === false || !Number.isFinite(to.x) || !Number.isFinite(to.y)) return points;
  if (points.some((p,i) => i !== index && p.x === to.x && p.y === to.y)) return points;
  const next = points.slice();
  next[index] = { ...points[index], x: to.x, y: to.y };
  if (preset === "triangle" && next.length >= 3) {
    const [a,b,c] = next;
    if (Math.abs((b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)) < 1e-8) return points;
  }
  return next;
}

export function tickValue(value: number, min: number, max: number, step: number) {
  const last = Math.floor((max - min) / step + 1e-9);
  const tick = Math.max(0, Math.min(last, Math.round((value - min) / step)));
  return Math.max(min, Math.min(max, Number((min + tick * step).toFixed(10))));
}

export function perpendicular(base: ProtractorLineSpec, dx: number, dy: number) {
  const x = base.x2 - base.x1, y = base.y2 - base.y1;
  const lengths = Math.hypot(x, y) * Math.hypot(dx, dy);
  return Number.isFinite(lengths) && lengths > 0 && Math.abs(x * dx + y * dy) <= lengths * 1e-8;
}

export function addVoxel(spec: Voxel3DWidgetProps, current: VoxelCoord[], next: VoxelCoord): VoxelCoord[] {
  const limits = [spec.gridCols, spec.maxLayers, spec.gridRows];
  if (next.some((n,i) => !Number.isInteger(n) || n < 0 || n >= (limits[i] ?? 6))) return current;
  const limit = spec.extraBlocksLimit ?? 0;
  if (limit <= 0 || [...spec.baseBlocks, ...current].some(b => b.every((n,i) => n === next[i]))) return current;
  return [...current, next].slice(-limit);
}

export function canFill(solids: Solid3DItemSpec[]) {
  return solids.length > 0 && solids.every(({shape, dimensions: { w, d, h, unit }}) =>
    (shape === "cuboid" || shape === "cube") && (unit ?? "cm") === "cm" &&
    [w,d,h].every(n => Number.isInteger(n) && n > 0 && n <= 8));
}
