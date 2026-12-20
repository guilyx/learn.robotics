"use client";

import { useMemo, useRef, useState } from "react";
import { Label, Readout, Segmented, VizFrame, clamp, scaleLinear, useSvgDrag } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";

/**
 * A tiny depth image (32 × 24) of a room with a box in it, and the point cloud you get by
 * back-projecting every pixel. Drag over the depth image to pick a pixel and see where its
 * point lands in 3D. View the cloud from the side or from above.
 */

const W = 560;
const H = 264;
const COLS = 32;
const ROWS = 24;
const F = 24; // px
const CX = (COLS - 1) / 2;
const CY = (ROWS - 1) / 2;
const CAM_H = 0.6; // camera height above the floor, m
const CELL = 7;
const IMG = { x: 14, y: 40 };
const PX = 62; // pixels per metre in the cloud views (both axes)
const VX = scaleLinear([0, 4.6], [262, 262 + 4.6 * PX]);
const SIDE_Y = scaleLinear([0, 2.9], [232, 232 - 2.9 * PX]);
const TOP_Y = scaleLinear([-1.7, 1.7], [248, 248 - 3.4 * PX]);
const BOX = { x0: -0.2, x1: 0.5, y0: CAM_H - 0.5, y1: CAM_H, z0: 1.8, z1: 2.4 }; // camera frame
const WALL_Z = 4.5;

function castPixel(u: number, v: number) {
  const d = [(u - CX) / F, (v - CY) / F, 1];
  let t = WALL_Z;
  if (d[1] > 0) t = Math.min(t, CAM_H / d[1]);
  // the box: slab test
  let lo = -Infinity;
  let hi = Infinity;
  const b = [
    [BOX.x0, BOX.x1],
    [BOX.y0, BOX.y1],
    [BOX.z0, BOX.z1],
  ];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-9) continue;
    const ta = b[k][0] / d[k];
    const tb = b[k][1] / d[k];
    lo = Math.max(lo, Math.min(ta, tb));
    hi = Math.min(hi, Math.max(ta, tb));
  }
  if (hi >= lo && lo > 0 && lo < t) t = lo;
  return t; // d has z = 1, so t is the depth Z
}

const backproject = (u: number, v: number, z: number) => ({ x: ((u - CX) * z) / F, y: ((v - CY) * z) / F, z });

export function DepthToCloud() {
  const [view, setView] = useState<"side" | "top">("side");
  const [pick, setPick] = useState({ u: 18, v: 15 });
  const svg = useRef<SVGSVGElement>(null);
  const drag = useSvgDrag(svg, (p) =>
    setPick({
      u: clamp(Math.floor((p.x - IMG.x) / CELL), 0, COLS - 1),
      v: clamp(Math.floor((p.y - IMG.y) / CELL), 0, ROWS - 1),
    }),
  );

  const depth = useMemo(() => {
    const out: number[][] = [];
    for (let v = 0; v < ROWS; v++) {
      out.push([]);
      for (let u = 0; u < COLS; u++) out[v].push(castPixel(u, v));
    }
    return out;
  }, []);

  const shade = (z: number) => mix(C.a, clamp(1 - (z - 0.8) / 4.2, 0.08, 0.95));
  const z = depth[pick.v][pick.u];
  const p = backproject(pick.u, pick.v, z);
  // where a camera-frame point goes in each view: forward → right; side: up = CAM_H - y; top: left (-x) = up
  const at = (q: { x: number; y: number; z: number }) =>
    view === "side" ? { x: VX(q.z), y: SIDE_Y(CAM_H - q.y) } : { x: VX(q.z), y: TOP_Y(-q.x) };
  const camAt = view === "side" ? { x: VX(0), y: SIDE_Y(CAM_H) } : { x: VX(0), y: TOP_Y(0) };
  const visible = (q: { x: number; y: number; z: number }) => (view === "side" ? CAM_H - q.y <= 2.9 : true);
  const hit = at(p);

  return (
    <VizFrame
      title="From depth image to point cloud"
      hint="Drag over the depth image"
      readouts={
        <>
          <Readout label="pixel (u, v)" value={`(${pick.u}, ${pick.v})`} color={C.signal} />
          <Readout label="depth Z" value={`${z.toFixed(2)} m`} color={C.a} />
          <Readout label="point (X, Y, Z)" value={`(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) m`} color={C.a} big />
        </>
      }
      controls={
        <Segmented
          label="Look at the cloud from"
          options={[
            { value: "side", label: "The side" },
            { value: "top", label: "Above" },
          ]}
          value={view}
          onChange={setView}
        />
      }
      caption={`A camera ${CAM_H} m above the floor, looking straight ahead, f = ${F} px. Stronger blue is nearer. Every pixel becomes one point; floor points are drawn fainter.`}
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A depth image and the 3D points it turns into">
        <text x={IMG.x} y={26} fontSize={12} fill={C.ink2}>
          depth image, 32 × 24
        </text>
        <g {...drag.handlers}>
          {depth.map((row, v) =>
            row.map((d, u) => (
              <rect key={`${u}-${v}`} x={IMG.x + u * CELL} y={IMG.y + v * CELL} width={CELL} height={CELL} fill={shade(d)} shapeRendering="crispEdges" />
            )),
          )}
        </g>
        <rect x={IMG.x} y={IMG.y} width={COLS * CELL} height={ROWS * CELL} fill="none" stroke={C.lineStrong} />
        <rect
          x={IMG.x + pick.u * CELL - 1.5}
          y={IMG.y + pick.v * CELL - 1.5}
          width={CELL + 3}
          height={CELL + 3}
          fill="none"
          stroke={C.signal}
          strokeWidth={2.5}
          pointerEvents="none"
        />
        <text x={IMG.x} y={IMG.y + ROWS * CELL + 16} fontSize={11} fill={C.ink3}>
          near
        </text>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <rect key={t} x={IMG.x + 32 + t * 120} y={IMG.y + ROWS * CELL + 7} width={30} height={10} fill={shade(0.8 + t * 3.8)} shapeRendering="crispEdges" />
        ))}
        <text x={IMG.x + 190} y={IMG.y + ROWS * CELL + 16} fontSize={11} fill={C.ink3}>
          far
        </text>

        {/* the cloud */}
        <text x={VX(0)} y={26} fontSize={12} fill={C.ink2}>
          {view === "side" ? "point cloud, from the side" : "point cloud, from above"}
        </text>
        {view === "side" ? (
          <line x1={VX(0)} x2={VX(4.6)} y1={SIDE_Y(0)} y2={SIDE_Y(0)} stroke={C.lineStrong} />
        ) : (
          <line x1={VX(0)} x2={VX(4.6)} y1={TOP_Y(0)} y2={TOP_Y(0)} stroke={C.line} strokeDasharray="2 4" />
        )}
        {depth.map((row, v) =>
          row.map((d, u) => {
            const q = backproject(u, v, d);
            if (!visible(q)) return null;
            const s = at(q);
            const onFloor = CAM_H - q.y < 0.03;
            return <circle key={`p${u}-${v}`} cx={s.x} cy={s.y} r={onFloor ? 1.6 : 2.2} fill={C.a} opacity={onFloor ? 0.45 : 0.9} />;
          }),
        )}
        <line x1={camAt.x} y1={camAt.y} x2={hit.x} y2={hit.y} stroke={C.signal} strokeWidth={1.5} strokeDasharray="4 3" />
        <circle cx={hit.x} cy={hit.y} r={5.5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />
        <path d={`M${camAt.x - 9} ${camAt.y - 6} L${camAt.x} ${camAt.y} L${camAt.x - 9} ${camAt.y + 6} Z`} fill={C.ink} />
        <Label x={camAt.x + 2} y={camAt.y + (view === "side" ? -10 : 18)} anchor="start" color={C.ink2} size={11}>
          camera
        </Label>
        {view === "side" ? (
          <Label x={VX(4.6)} y={SIDE_Y(0) + 15} anchor="end" color={C.ink3} size={11}>
            floor
          </Label>
        ) : (
          <>
            <Label x={VX(4.6)} y={TOP_Y(1.7) + 12} anchor="end" color={C.ink3} size={11}>
              left
            </Label>
            <Label x={VX(4.6)} y={TOP_Y(-1.7) - 4} anchor="end" color={C.ink3} size={11}>
              right
            </Label>
          </>
        )}
      </svg>
    </VizFrame>
  );
}
