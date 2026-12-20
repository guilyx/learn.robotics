"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Label, Legend, Readout, Segmented, VizButton, VizFrame, clamp, scaleLinear, svgPoint, useReadableFontSize } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { HEX_LEGS, QUAD_LEGS, convexHull, rnd, stabilityMargin, type XY } from "./legged";
import { ComMark, pathD } from "./parts";

/**
 * A walking robot seen from above. Feet on the ground make the support polygon (blue); the
 * centre of mass (here, the middle of the body) must sit above it. Tap a foot to lift it, drag
 * feet to move them, drag the body to shift its weight.
 */

const W = 560;
const H = 330;
const PX = 380; // pixels per metre, the same on x and y
const X = scaleLinear([-W / 2 / PX, W / 2 / PX], [0, W]);
const Y = scaleLinear([-H / 2 / PX, H / 2 / PX], [H, 0]);
const BODY = { hx: 0.25, hy: 0.12 };
const EDGE = 0.0005; // within half a millimetre counts as "on the edge"

type Foot = { id: string; x: number; y: number; up: boolean };

const start = (n: 4 | 6, lifted: string[]): Foot[] =>
  (n === 4 ? QUAD_LEGS : HEX_LEGS).map((l) => ({ id: l.id, x: l.x, y: l.y, up: lifted.includes(l.id) }));

/** Hip positions on the body, in the body frame. */
const hipOf = (id: string): XY => {
  const front = id === "LF" || id === "RF" || id === "L1" || id === "R1";
  const hind = id === "LH" || id === "RH" || id === "L3" || id === "R3";
  const left = id.startsWith("L");
  return { x: front ? 0.2 : hind ? -0.2 : 0, y: left ? BODY.hy : -BODY.hy };
};

export function SupportPolygon({ legs = 4, lifted = "" }: { legs?: number; lifted?: string }) {
  const n0 = (Number(legs) === 6 ? 6 : 4) as 4 | 6;
  const lifted0 = String(lifted).split(",").filter(Boolean);
  const [n, setN] = useState<4 | 6>(n0);
  const [feet, setFeet] = useState<Foot[]>(() => start(n0, lifted0));
  const [body, setBody] = useState<XY>({ x: 0, y: 0 });
  const svg = useRef<SVGSVGElement>(null);
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 18);
  const drag = useRef<null | { kind: "foot" | "body"; i: number; from: XY; grab: XY; moved: boolean }>(null);
  const [dragging, setDragging] = useState(false);

  const down = feet.filter((f) => !f.up);
  const hull = convexHull(down);
  const m = stabilityMargin(body, hull);
  const margin = m?.margin ?? null;
  const onEdge = margin !== null && Math.abs(margin) < EDGE && down.length >= 3;
  const stable = margin !== null && margin >= EDGE;

  useEffect(() => {
    if (!dragging) return;
    const move = (e: PointerEvent) => {
      const d = drag.current;
      const el = svg.current;
      if (!d || !el) return;
      const p = svgPoint(el, e);
      if (Math.hypot(p.x - d.from.x, p.y - d.from.y) > 5) d.moved = true;
      if (!d.moved) return;
      const wx = clamp(X.invert(p.x) - d.grab.x, -0.7, 0.7);
      const wy = clamp(Y.invert(p.y) - d.grab.y, -0.4, 0.4);
      if (d.kind === "body") setBody({ x: clamp(wx, -0.35, 0.35), y: clamp(wy, -0.25, 0.25) });
      else setFeet((fs) => fs.map((f, i) => (i === d.i ? { ...f, x: wx, y: wy } : f)));
    };
    const up = () => {
      const d = drag.current;
      if (d && d.kind === "foot" && !d.moved) setFeet((fs) => fs.map((f, i) => (i === d.i ? { ...f, up: !f.up } : f)));
      drag.current = null;
      setDragging(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragging]);

  const begin = (kind: "foot" | "body", i: number, at: XY) => (e: ReactPointerEvent) => {
    const el = svg.current;
    if (!el) return;
    e.preventDefault();
    const p = svgPoint(el, e);
    drag.current = { kind, i, from: p, grab: { x: X.invert(p.x) - at.x, y: Y.invert(p.y) - at.y }, moved: false };
    setDragging(true);
  };

  const reset = (k: 4 | 6 = n) => {
    setFeet(start(k, k === n0 ? lifted0 : []));
    setBody({ x: 0, y: 0 });
  };

  const bodyRect = [
    { x: body.x - BODY.hx, y: body.y - BODY.hy },
    { x: body.x + BODY.hx, y: body.y - BODY.hy },
    { x: body.x + BODY.hx, y: body.y + BODY.hy },
    { x: body.x - BODY.hx, y: body.y + BODY.hy },
  ];

  let status: string;
  let colour: string = C.good;
  if (margin === null) {
    status = "no feet down";
    colour = C.b;
  } else if (down.length < 3) {
    status = `${down.length === 1 ? "one foot" : "two feet"}: falls over`;
    colour = C.b;
  } else if (onEdge) {
    status = "0.00 m: right on the edge";
    colour = C.gradInk;
  } else if (stable) {
    status = `${(margin * 100).toFixed(1)} cm to spare`;
  } else {
    status = `${(-margin * 100).toFixed(1)} cm outside: falls over`;
    colour = C.b;
  }

  return (
    <VizFrame
      title="The support polygon"
      hint="Tap a foot to lift it; drag feet or the body"
      readouts={
        <>
          <Readout label="feet down" value={down.length} />
          <Readout label="stability margin" value={status} color={colour} big />
        </>
      }
      controls={
        <>
          <Segmented
            label="Robot"
            options={[
              { value: 4 as const, label: "Four legs" },
              { value: 6 as const, label: "Six legs" },
            ]}
            value={n}
            onChange={(k) => {
              setN(k);
              reset(k);
            }}
          />
          <div className="flex items-end gap-2">
            <VizButton onClick={() => reset()}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "support polygon: around the feet on the ground" },
            { color: C.ink, label: "centre of mass (seen from above)" },
            { color: C.b, label: "outside: no way to stand", shape: "line" },
          ]}
        />
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A walking robot from above, with its support polygon and centre of mass">
          <g ref={fsRef} />
        {/* floor grid, 10 cm */}
        {Array.from({ length: 15 }, (_, i) => (i - 7) / 10).map((g) => (
          <line key={`x${g}`} x1={rnd(X(g))} x2={rnd(X(g))} y1={0} y2={H} stroke={C.line} />
        ))}
        {Array.from({ length: 9 }, (_, i) => (i - 4) / 10).map((g) => (
          <line key={`y${g}`} y1={rnd(Y(g))} y2={rnd(Y(g))} x1={0} x2={W} stroke={C.line} />
        ))}

        {/* support polygon */}
        {hull.length >= 3 && (
          <path d={pathD(hull.map((p) => ({ x: X(p.x), y: Y(p.y) })), true)} fill={mix(C.a, 0.16)} stroke={C.a} strokeWidth={2.2} strokeLinejoin="round" />
        )}
        {hull.length === 2 && <line x1={X(hull[0].x)} y1={Y(hull[0].y)} x2={X(hull[1].x)} y2={Y(hull[1].y)} stroke={C.a} strokeWidth={3} strokeLinecap="round" />}

        {/* legs */}
        {feet.map((f) => {
          const h = hipOf(f.id);
          return (
            <line
              key={`leg${f.id}`}
              x1={rnd(X(body.x + h.x))}
              y1={rnd(Y(body.y + h.y))}
              x2={rnd(X(f.x))}
              y2={rnd(Y(f.y))}
              stroke={f.up ? C.ink3 : C.ink}
              strokeWidth={f.up ? 2.5 : 4.5}
              strokeLinecap="round"
              strokeDasharray={f.up ? "5 5" : undefined}
            />
          );
        })}

        {/* body (drag to shift the weight) */}
        <g onPointerDown={begin("body", -1, body)} style={{ touchAction: "none", cursor: dragging ? "grabbing" : "grab" }}>
          <path d={pathD(bodyRect.map((p) => ({ x: X(p.x), y: Y(p.y) })), true)} fill={mix(C.surface, 0.85, "transparent")} stroke={C.ink} strokeWidth={2.4} strokeLinejoin="round" />
          {/* heading tick: the robot faces +x */}
          <line x1={rnd(X(body.x + BODY.hx - 0.06))} x2={rnd(X(body.x + BODY.hx + 0.03))} y1={rnd(Y(body.y))} y2={rnd(Y(body.y))} stroke={C.ink} strokeWidth={2.4} strokeLinecap="round" />
        </g>

        {/* margin: from the centre of mass to the nearest edge */}
        {m && down.length >= 2 && (
          <line
            x1={rnd(X(body.x))}
            y1={rnd(Y(body.y))}
            x2={rnd(X(m.nearest.x))}
            y2={rnd(Y(m.nearest.y))}
            stroke={stable || onEdge ? C.ink2 : C.b}
            strokeWidth={2}
            strokeDasharray={stable ? "3 3" : undefined}
          />
        )}
        <g pointerEvents="none">
          <ComMark x={X(body.x)} y={Y(body.y)} r={9} color={stable || onEdge ? C.ink : C.b} />
        </g>

        {/* feet */}
        {feet.map((f, i) => (
          <g key={f.id} onPointerDown={begin("foot", i, f)} style={{ touchAction: "none", cursor: "pointer" }}>
            <circle cx={rnd(X(f.x))} cy={rnd(Y(f.y))} r={20} fill="transparent" />
            {f.up ? (
              <circle cx={rnd(X(f.x))} cy={rnd(Y(f.y))} r={9} fill={C.surface} stroke={C.ink3} strokeWidth={2} strokeDasharray="3 3" />
            ) : (
              <circle cx={rnd(X(f.x))} cy={rnd(Y(f.y))} r={9} fill={C.ink} stroke={C.surface} strokeWidth={2} />
            )}
          </g>
        ))}
        <Label x={X(body.x + BODY.hx) + 30} y={rnd(Y(body.y) + 4)} anchor="start" color={C.ink3} size={fs}>
          front
        </Label>
      </svg>
    </VizFrame>
  );
}
