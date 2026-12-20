"use client";

import { useMemo, useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Legend,
  Obstacle,
  Readout,
  RobotGlyph,
  Segmented,
  VizFrame,
  clamp,
  scaleLinear,
  useReadableFontSize,
  useSvgDrag,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { inRect, type Rect, type Vec } from "@/lib/sim";

/**
 * Where lidar goes wrong. Glass lets the beam through, a mirror bounces it into a phantom room,
 * a black sofa swallows it unless it's close, and an open door leads to nothing within range.
 * Switch to "what the robot measured" to see the scan the way the robot gets it.
 */

const W = 560;
const PX = 56; // pixels per metre, both axes
const X = scaleLinear([-3.4, 6], [W - 12 - 9.4 * PX, W - 12]);
const Y = scaleLinear([0, 5], [18 + 5 * PX, 18]);
const H = 5 * PX + 36;
const MAX_RANGE = 6;
const BLACK_LIMIT = 1.5; // a black surface only echoes from closer than this
const N = 90;

type Kind = "wall" | "glass" | "mirror" | "black";
type Seg = { a: Vec; b: Vec; kind: Kind };

const ROOM_W = 6;
const SOFA: Rect = { x0: 1.1, y0: 4.35, x1: 2.9, y1: 5 };
const TABLE: Rect = { x0: 4.7, y0: 0.5, x1: 5.4, y1: 1.1 };
const BOX: Rect = { x0: 2.3, y0: 0.9, x1: 2.8, y1: 1.4 };
const GLASS_X = 4.0;
const GLASS_Y = 2.0;
const MIRROR = { y0: 0.5, y1: 4.2 }; // on the left wall, x = 0
const DOOR = { x0: 3.7, x1: 4.7 }; // in the top wall, y = 5

const seg = (ax: number, ay: number, bx: number, by: number, kind: Kind): Seg => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, kind });
const box = (r: Rect, kind: Kind): Seg[] => [
  seg(r.x0, r.y0, r.x1, r.y0, kind),
  seg(r.x1, r.y0, r.x1, r.y1, kind),
  seg(r.x1, r.y1, r.x0, r.y1, kind),
  seg(r.x0, r.y1, r.x0, r.y0, kind),
];

const SEGS: Seg[] = [
  seg(0, 0, ROOM_W, 0, "wall"),
  seg(ROOM_W, 0, ROOM_W, 5, "wall"),
  seg(ROOM_W, 5, DOOR.x1, 5, "wall"),
  seg(DOOR.x0, 5, 0, 5, "wall"),
  seg(0, 5, 0, MIRROR.y1, "wall"),
  seg(0, MIRROR.y1, 0, MIRROR.y0, "mirror"),
  seg(0, MIRROR.y0, 0, 0, "wall"),
  seg(GLASS_X, 0, GLASS_X, GLASS_Y, "glass"),
  seg(GLASS_X, GLASS_Y, ROOM_W, GLASS_Y, "glass"),
  ...box(SOFA, "black"),
  ...box(TABLE, "wall"),
  ...box(BOX, "wall"),
];

function intersect(o: Vec, dx: number, dy: number, s: Seg) {
  const ex = s.b.x - s.a.x;
  const ey = s.b.y - s.a.y;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return Infinity;
  const fx = s.a.x - o.x;
  const fy = s.a.y - o.y;
  const t = (fx * ey - fy * ex) / den;
  const u = (fx * dy - fy * dx) / den;
  return t > 1e-6 && u >= 0 && u <= 1 ? t : Infinity;
}

type Outcome = "ok" | "glass" | "mirror" | "absorbed" | "none";
type Traced = { angle: number; outcome: Outcome; path: Vec[]; reported: number | null };

/** Follow one beam through the room. */
function trace(o: Vec, angle: number): Traced {
  let origin = o;
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  let travelled = 0;
  let crossedGlass = false;
  let bounced = false;
  const path: Vec[] = [o];
  for (let bounce = 0; bounce < 3; bounce++) {
    let best = Infinity;
    let hit: Seg | null = null;
    for (const s of SEGS) {
      const t = intersect(origin, dx, dy, s);
      if (t < best) {
        best = t;
        hit = s;
      }
    }
    // glass is see-through: note it and keep looking past it
    while (hit && hit.kind === "glass") {
      crossedGlass = true;
      const from = best;
      best = Infinity;
      let next: Seg | null = null;
      for (const s of SEGS) {
        const t = intersect(origin, dx, dy, s);
        if (t > from + 1e-6 && t < best) {
          best = t;
          next = s;
        }
      }
      hit = next;
    }
    const left = MAX_RANGE - travelled;
    if (!hit || best > left) {
      path.push({ x: origin.x + dx * left, y: origin.y + dy * left });
      return { angle, outcome: "none", path, reported: null };
    }
    const p = { x: origin.x + dx * best, y: origin.y + dy * best };
    path.push(p);
    travelled += best;
    if (hit.kind === "mirror") {
      bounced = true;
      dx = -dx; // the mirror lies along x = 0
      origin = p;
      continue;
    }
    if (hit.kind === "black" && travelled > BLACK_LIMIT) return { angle, outcome: "absorbed", path, reported: null };
    return { angle, outcome: bounced ? "mirror" : crossedGlass ? "glass" : "ok", path, reported: travelled };
  }
  return { angle, outcome: "none", path, reported: null };
}

const solid = [SOFA, TABLE, BOX];
const canStand = (x: number, y: number) =>
  inRect({ x, y }, { x0: 0.25, y0: 0.25, x1: ROOM_W - 0.25, y1: 4.75 }) &&
  !solid.some((r) => inRect({ x, y }, r, 0.22)) &&
  !(Math.abs(x - GLASS_X) < 0.22 && y < GLASS_Y + 0.22) &&
  !(Math.abs(y - GLASS_Y) < 0.22 && x > GLASS_X - 0.22);

export function LidarFailures() {
  const [pos, setPos] = useState({ x: 2.0, y: 2.7 });
  const [view, setView] = useState<"all" | "robot">("all");
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12);

  const drag = useSvgDrag(svg, (p) => {
    const x = clamp(X.invert(p.x), 0.25, ROOM_W - 0.25);
    const y = clamp(Y.invert(p.y), 0.25, 4.75);
    if (canStand(x, y)) setPos({ x, y });
  });

  const beams = useMemo(
    () => Array.from({ length: N }, (_, i) => trace(pos, -Math.PI + (i * 2 * Math.PI) / N)),
    [pos],
  );
  const count = (k: Outcome[]) => beams.filter((b) => k.includes(b.outcome)).length;
  const robotView = view === "robot";
  const cx = X(pos.x);
  const cy = Y(pos.y);
  const pt = (p: Vec) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`;

  return (
    <VizFrame
      title="When the laser lies"
      hint="Drag the robot around the room"
      readouts={
        <>
          <Readout label="right" value={count(["ok"])} color={C.a} />
          <Readout label="wrong range" value={count(["glass", "mirror"])} color={C.b} />
          <Readout label="no echo" value={count(["absorbed", "none"])} color={C.ink2} />
        </>
      }
      controls={
        <Segmented
          label="Show"
          options={[
            { value: "all", label: "What's really there" },
            { value: "robot", label: "What the robot measured" },
          ]}
          value={view}
          onChange={setView}
        />
      }
      caption={
        robotView ? (
          "The robot only gets angles and ranges. It can't tell which readings are wrong, or why a beam came back empty."
        ) : (
          <Legend
            items={[
              { color: C.a, label: "right reading" },
              { color: C.b, label: "wrong range (through glass, off the mirror)" },
              { color: C.ink3, label: "no echo", shape: "line" },
            ]}
          />
        )
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A lidar in a room with glass, a mirror, a black sofa and an open door">
          <g ref={fsRef} />
        <HatchDefs id={ids.hatch} />
        {!robotView && (
          <g>
            {/* the space behind the mirror: nothing is there */}
            <Label x={X(-1.7)} y={Y(4.7)} color={C.ink3} size={fs}>
              behind the mirror:
            </Label>
            <Label x={X(-1.7)} y={Y(4.7) + fs * 1.3} color={C.ink3} size={fs}>
              solid brick
            </Label>
            {/* walls (with a gap for the door) */}
            <path
              d={`M${X(DOOR.x0)} ${Y(5)} L${X(0)} ${Y(5)} L${X(0)} ${Y(MIRROR.y1)} M${X(0)} ${Y(MIRROR.y0)} L${X(0)} ${Y(0)} L${X(ROOM_W)} ${Y(0)} L${X(ROOM_W)} ${Y(5)} L${X(DOOR.x1)} ${Y(5)}`}
              fill="none"
              stroke={C.ink2}
              strokeWidth={3}
            />
            <Label x={X((DOOR.x0 + DOOR.x1) / 2)} y={Y(5) + fs + 4} color={C.ink3} size={fs}>
              open door
            </Label>
            {/* mirror */}
            <line x1={X(0)} x2={X(0)} y1={Y(MIRROR.y0)} y2={Y(MIRROR.y1)} stroke={C.ink} strokeWidth={4} />
            {Array.from({ length: 16 }, (_, i) => {
              const y = Y(MIRROR.y1) + 6 + i * ((Y(MIRROR.y0) - Y(MIRROR.y1) - 12) / 15);
              return <line key={i} x1={X(0) - 2} x2={X(0) - 9} y1={y} y2={y + 6} stroke={C.ink3} strokeWidth={1} />;
            })}
            <Label x={X(0) + 6} y={Y(MIRROR.y1) + fs + 2} anchor="start" color={C.ink2} size={fs}>
              mirror
            </Label>
            {/* glass */}
            <path
              d={`M${X(GLASS_X)} ${Y(0)} L${X(GLASS_X)} ${Y(GLASS_Y)} L${X(ROOM_W)} ${Y(GLASS_Y)}`}
              fill="none"
              stroke={mix(C.a, 0.35)}
              strokeWidth={5}
            />
            <path d={`M${X(GLASS_X)} ${Y(0)} L${X(GLASS_X)} ${Y(GLASS_Y)} L${X(ROOM_W)} ${Y(GLASS_Y)}`} fill="none" stroke={C.a} strokeWidth={1} />
            <Label x={X(GLASS_X) + 6} y={Y(GLASS_Y) - 8} anchor="start" color={C.a} size={fs}>
              glass wall
            </Label>
            {/* furniture */}
            <Obstacle {...worldRect(TABLE, X, Y)} hatchId={ids.hatch} />
            <Obstacle {...worldRect(BOX, X, Y)} hatchId={ids.hatch} />
            <rect {...worldRect(SOFA, X, Y)} rx={6} fill={C.ink} />
            <Label x={X((SOFA.x0 + SOFA.x1) / 2)} y={Y(SOFA.y0) + fs + 3} color={C.ink2} size={fs}>
              black sofa
            </Label>
          </g>
        )}

        {/* beams */}
        {beams.map((b, i) => {
          if (robotView) {
            const a = b.angle;
            const r = b.reported ?? MAX_RANGE;
            return (
              <line
                key={i}
                x1={cx}
                y1={cy}
                x2={X(pos.x + r * Math.cos(a))}
                y2={Y(pos.y + r * Math.sin(a))}
                stroke={b.reported === null ? C.ink3 : C.a}
                strokeOpacity={b.reported === null ? 0.45 : 0.2}
                strokeDasharray={b.reported === null ? "3 4" : undefined}
              />
            );
          }
          const wrong = b.outcome === "glass" || b.outcome === "mirror";
          return (
            <polyline
              key={i}
              points={b.path.map(pt).join(" ")}
              fill="none"
              stroke={b.reported === null ? C.ink3 : wrong ? C.b : C.a}
              strokeOpacity={b.reported === null ? 0.5 : wrong ? 0.45 : 0.22}
              strokeDasharray={b.reported === null ? "3 4" : undefined}
            />
          );
        })}
        {/* reported points: where the robot thinks each echo came from (straight out from the lidar) */}
        {beams.map((b, i) => {
          if (b.reported === null) return null;
          const p = { x: pos.x + b.reported * Math.cos(b.angle), y: pos.y + b.reported * Math.sin(b.angle) };
          const wrong = b.outcome === "glass" || b.outcome === "mirror";
          return <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={3} fill={robotView ? C.a : wrong ? C.b : C.a} />;
        })}

        <g {...drag.handlers}>
          <circle cx={cx} cy={cy} r={24} fill="transparent" />
          <RobotGlyph x={cx} y={cy} theta={Math.PI / 2} r={12} />
        </g>
      </svg>
    </VizFrame>
  );
}
