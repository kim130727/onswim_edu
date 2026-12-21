import { handleRadius, handleHitWidth } from "./touchHandles";
import { useMemo, useRef, useState } from "react";
import { Circle, Group, Line } from "react-konva";
import { transformLocalPoint } from "./shapeBoundsUtil";
import type Konva from "konva";
import { barGeometry, decimalCell, minuteHandLength, readVisualAid, rulerStep, visualAidImage, type VisualAid } from "@modu/student-renderer";
import type { CircleShape, EditorShape, ImageShape } from "../../types/editorShape";

type Point = { x: number; y: number };
type Handle = { point: Point; color?: string; change: (p: Point) => [VisualAid, string] };
type Props = {
  shape: CircleShape | ImageShape;
  scale: number;
  onAdjust: (shape: EditorShape, commit: boolean, point: Point, label: string) => void;
};
const limit = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const degrees = (p: Point) => (Math.atan2(p.x - 130, 130 - p.y) * 180 / Math.PI + 360) % 360;
const tip = (deg: number, length: number) => ({
  x: 130 + Math.sin(deg * Math.PI / 180) * length, y: 130 - Math.cos(deg * Math.PI / 180) * length,
});

function aidHandles(a: VisualAid): Handle[] {
  switch (a.kind) {
    case "clock": {
      const hourAngle = (a.hour % 12) * 30 + a.minute / 2;
      const time = (hour: number, minute: number): [VisualAid, string] => [
        { ...a, hour, minute }, `${hour}시 ${minute}분`,
      ];
      return [
        { point: tip(hourAngle, 48), color: "#244969", change: p =>
          time((Math.round((degrees(p) - a.minute / 2) / 30) + 12) % 12 || 12, a.minute) },
        { point: tip(a.minute * 6, minuteHandLength(a.numbers)), color: "#c14538", change: p => {
          const minute = Math.round(degrees(p) / 6) % 60;
          const delta = minute - a.minute;
          const hour = (a.hour + (delta < -30 ? 1 : delta > 30 ? -1 : 0) + 12) % 12 || 12;
          return time(hour, minute);
        } },
      ];
    }
    case "ruler": {
      const step = rulerStep(a.length);
      const divisions = a.millimeters ? 10 : 1;
      return a.segment === null ? [] : [{
        point: { x: 20 + a.segment * step, y: 15 },
        change: p => {
          const segment = limit(Math.round((p.x - 20) / step * divisions), 1, a.length * divisions) / divisions;
          return [{ ...a, segment }, `${segment} cm`];
        },
      }];
    }
    case "decimal": {
      const cell = decimalCell(a.places);
      const count = Math.round(a.value * 10 ** a.places);
      const row = Math.max(0, Math.floor((count - 1) / 10));
      return [{
        point: { x: 2 + (count - row * 10) * cell, y: 2 + (row + 0.5) * cell },
        change: p => {
          const r = a.places === 1 ? 0 : limit(Math.floor((p.y - 2) / cell), 0, 9);
          const value = (r * 10 + limit(Math.round((p.x - 2) / cell), 0, 10)) / 10 ** a.places;
          return [{ ...a, value }, value.toFixed(a.places)];
        },
      }];
    }
    case "bars": {
      const { ticks, step, col, y } = barGeometry(a);
      return a.entries.map((entry, i) => ({
        point: { x: 64 + (i + 0.5) * col, y: y(entry.value) },
        change: p => {
          const value = limit(Math.round((256 - p.y) * ticks * step / 200), 0, Math.min(9999, ticks * step));
          return [{ ...a, axisMax: ticks * step, entries: a.entries.map((v, j) => j === i ? { ...v, value } : v) }, `${entry.label} ${value}${a.unit}`];
        },
      }));
    }
    default:
      return [];
  }
}

export function DirectHandles({ shape, scale, onAdjust }: Props) {
  const src = shape.type === "image" ? shape.src : "";
  const original = useMemo(() => readVisualAid(src), [src]);
  const [live, setLive] = useState<VisualAid | null>(null);
  const [radiusPoint, setRadiusPoint] = useState<Point | null>(null);
  const lastImage = useRef<{ config: string; src: string } | null>(null);
  const previous = useRef<VisualAid | null>(null);
  const start = useRef<Point | null>(null);
  const size = useMemo(() => original && visualAidImage(original), [original]);
  const grip = (point: Point, index: number, change: (p: Point, commit: boolean) => void, color = "#18735c") => {
    const drag = (e: Konva.KonvaEventObject<DragEvent>, commit: boolean) => {
      e.cancelBubble = true;
      const target = e.target;
      const pos = target.getParent()?.getRelativePointerPosition();
      if (!pos) return;
      const delta = start.current ?? { x: 0, y: 0 };
      change({ x: pos.x + delta.x, y: pos.y + delta.y }, commit);
      if (commit) start.current = null;
    };
    return <Circle key={index} x={point.x} y={point.y} draggable radius={handleRadius / scale}
      stroke="white" strokeWidth={2 / scale} fill={color} hitStrokeWidth={handleHitWidth / scale}
      shadowBlur={3 / scale} shadowOpacity={0.25}
      onPointerDown={e => {
        e.cancelBubble = true;
        const p = e.target.getParent()?.getRelativePointerPosition();
        if (p) start.current = { x: point.x - p.x, y: point.y - p.y };
      }}
      onMouseEnter={e => { e.target.getStage()!.container().style.cursor = "grab"; }}
      onMouseLeave={e => { e.target.getStage()!.container().style.cursor = ""; }}
      onDragMove={e => drag(e, false)} onDragEnd={e => drag(e, true)} />;
  };
  if (shape.type === "circle") {
    if (shape.radius * scale < 18 && !radiusPoint) {
      return <Circle x={shape.x} y={shape.y} radius={shape.radius + 4 / scale}
        stroke="#18735c" strokeWidth={1.5 / scale} listening={false} />;
    }
    const center = { x: shape.x, y: shape.y };
    const edge = radiusPoint ?? { x: shape.x + shape.radius, y: shape.y };
    return <>
      <Line listening={false} points={[center.x, center.y, edge.x, edge.y]} stroke="#18735c"
        strokeWidth={1.5 / scale} dash={[4 / scale, 4 / scale]} />
      {grip(center, 0, (p, commit) => {
        onAdjust({ ...shape, ...p }, commit, p, `(${Math.round(p.x)}, ${Math.round(p.y)})`);
      }, "#315fc5")}
      {grip(edge, 1, (p, commit) => {
        const radius = Math.max(2, Math.round(Math.hypot(p.x - center.x, p.y - center.y) * 10) / 10);
        setRadiusPoint(commit ? null : p);
        onAdjust({ ...shape, radius }, commit, p, `반지름 ${radius}`);
      })}
    </>;
  }
  if (!original || !size) return null;
  const ratio = Math.min(shape.width / size.width, shape.height / size.height);
  const ox = (shape.width - size.width * ratio) / 2;
  const oy = (shape.height - size.height * ratio) / 2;
  const controls = aidHandles(original);
  return <Group x={shape.x} y={shape.y} offsetX={shape.offsetX} offsetY={shape.offsetY} rotation={shape.rotation}>
    {aidHandles(live ?? original).map(({ point, color }, i) => grip(
      { x: ox + point.x * ratio, y: oy + point.y * ratio }, i, (p, commit) => {
        // Track successive minute changes through twelve, while preserving the starting graph scale.
        const control = original.kind === "clock" && previous.current ? aidHandles(previous.current)[i] : controls[i];
        const [next, label] = control.change({ x: (p.x - ox) / ratio, y: (p.y - oy) / ratio });
        previous.current = commit ? null : next;
        setLive(commit ? null : next);
        const config = JSON.stringify(next);
        if (lastImage.current?.config !== config) lastImage.current = { config, src: visualAidImage(next).src };
        const at = transformLocalPoint(p, shape.x, shape.y, shape.rotation, shape.offsetX, shape.offsetY);
        onAdjust({ ...shape, src: lastImage.current.src }, commit, at, label);
      }, color,
    ))}
  </Group>;
}
