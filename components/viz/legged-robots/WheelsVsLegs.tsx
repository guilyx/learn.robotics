"use client";

import { useMemo, useState } from "react";
import {
  HatchDefs,
  Label,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useSvgIds,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { makeTerrain, rnd, OBSTACLE_X, STAIR, type TerrainKind, type XY } from "./legged";
import { LEG, SIM_DT, WHEEL_R, simLegs, simWheels } from "./terrainSim";
import { SideLeg, pathD, usePlayback } from "./parts";

/**
 * The same terrain, two robots. A wheeled robot (10 cm wheels) needs ground under it all the way;
 * a walking robot only needs places to put its feet. Pick an obstacle and a size, then press Go.
 */

const W = 560;
const H = 216;
const PX = 147; // pixels per metre, the same on x and y
const X = scaleLinear([-0.06, -0.06 + W / PX], [0, W]);
const GROUND_Y = 150;
const Y = scaleLinear([0, 1], [GROUND_Y, GROUND_Y - PX]);
const P = (p: XY) => ({ x: X(p.x), y: Y(p.y) });

const SIZE: Record<Exclude<TerrainKind, "stairs">, { min: number; max: number; step: number; label: string; initial: number }> = {
  kerb: { min: 0.04, max: 0.3, step: 0.02, label: "Kerb height", initial: 0.16 },
  gap: { min: 0.05, max: 0.5, step: 0.05, label: "Gap width", initial: 0.3 },
};

function WheeledRobot({ front, rear }: { front: XY; rear: XY }) {
  const f = P(front);
  const r = P(rear);
  const dx = f.x - r.x;
  const dy = f.y - r.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  // chassis: a box riding just above the axles
  const nx = uy;
  const ny = -ux; // "up" relative to the chassis (SVG y is down)
  const off = 0.06 * PX;
  const th = 0.09 * PX;
  const ext = 0.06 * PX;
  const a = { x: r.x - ux * ext + nx * off, y: r.y - uy * ext + ny * off };
  const b = { x: f.x + ux * ext + nx * off, y: f.y + uy * ext + ny * off };
  const box = [a, b, { x: b.x + nx * th, y: b.y + ny * th }, { x: a.x + nx * th, y: a.y + ny * th }];
  const wr = WHEEL_R * PX;
  return (
    <g>
      <path d={pathD(box, true)} fill={C.surface} stroke={C.ink} strokeWidth={2.2} strokeLinejoin="round" />
      {[r, f].map((w, i) => (
        <g key={i}>
          <line x1={rnd(w.x)} y1={rnd(w.y)} x2={rnd(w.x + nx * off)} y2={rnd(w.y + ny * off)} stroke={C.ink} strokeWidth={3} />
          <circle cx={rnd(w.x)} cy={rnd(w.y)} r={wr} fill={C.surface2} stroke={C.ink} strokeWidth={2.4} />
          <circle cx={rnd(w.x)} cy={rnd(w.y)} r={2.6} fill={C.ink} />
        </g>
      ))}
    </g>
  );
}

function LeggedRobot({ hips, knees, feet, swinging }: { hips: [XY, XY]; knees: [XY, XY]; feet: [XY, XY]; swinging: [boolean, boolean] }) {
  const h = hips.map(P);
  const dx = h[1].x - h[0].x;
  const dy = h[1].y - h[0].y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const nx = uy;
  const ny = -ux;
  const ext = 0.07 * PX;
  const th = 0.1 * PX;
  const a = { x: h[0].x - ux * ext - nx * 4, y: h[0].y - uy * ext - ny * 4 };
  const b = { x: h[1].x + ux * ext - nx * 4, y: h[1].y + uy * ext - ny * 4 };
  const box = [a, b, { x: b.x + nx * th, y: b.y + ny * th }, { x: a.x + nx * th, y: a.y + ny * th }];
  return (
    <g>
      {[0, 1].map((i) => (
        <SideLeg key={i} hip={h[i]} knee={P(knees[i])} foot={P(feet[i])} width={4.6} footColor={swinging[i] ? C.ink3 : C.ink} />
      ))}
      <path d={pathD(box, true)} fill={C.surface} stroke={C.ink} strokeWidth={2.2} strokeLinejoin="round" />
      {[0, 1].map((i) => (
        <circle key={i} cx={rnd(h[i].x)} cy={rnd(h[i].y)} r={4} fill={C.surface} stroke={C.ink} strokeWidth={1.8} />
      ))}
    </g>
  );
}

export function WheelsVsLegs({ terrain = "kerb", robot = "wheels" }: { terrain?: TerrainKind; robot?: "wheels" | "legs" }) {
  const [kind, setKind] = useState<TerrainKind>(terrain);
  const [sizes, setSizes] = useState({ kerb: SIZE.kerb.initial, gap: SIZE.gap.initial });
  const [who, setWho] = useState<"wheels" | "legs">(robot);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 18);

  const size = kind === "stairs" ? 0 : sizes[kind];
  const t = useMemo(() => makeTerrain(kind, size), [kind, size]);
  const sim = useMemo(() => (who === "wheels" ? { kind: "wheels" as const, ...simWheels(t) } : { kind: "legs" as const, ...simLegs(t) }), [t, who]);
  const duration = (sim.frames.length - 1) * SIM_DT + 0.3;
  const play = usePlayback(duration);
  const idx = play.started ? Math.min(sim.frames.length - 1, Math.floor(play.t / SIM_DT)) : 0;
  const finished = play.done;

  const reset = () => play.reset();

  // ground
  const bottom = H + 4;
  const blocks = t.blocks.map((b) => {
    const x0 = Math.max(-1, b.x0);
    return { x: X(x0), y: Y(b.top), w: X(b.x1) - X(x0), h: bottom - Y(b.top) };
  });

  const frame = sim.frames[idx];

  return (
    <VizFrame
      title="Wheels or legs?"
      hint="Pick an obstacle, then press Go"
      readouts={
        <>
          <Readout label="wheel radius" value="10 cm" />
          <Readout
            label="result"
            value={!finished ? (play.playing ? "…" : "press Go") : sim.outcome.message}
            color={!finished ? C.ink3 : sim.outcome.ok ? C.good : C.b}
            big
          />
        </>
      }
      controls={
        <>
          <Segmented
            label="Obstacle"
            options={[
              { value: "kerb" as const, label: "Kerb" },
              { value: "gap" as const, label: "Gap" },
              { value: "stairs" as const, label: "Stairs" },
            ]}
            value={kind}
            onChange={(v) => {
              setKind(v);
              reset();
            }}
          />
          <Segmented
            label="Robot"
            options={[
              { value: "wheels" as const, label: "Wheels" },
              { value: "legs" as const, label: "Legs" },
            ]}
            value={who}
            onChange={(v) => {
              setWho(v);
              reset();
            }}
          />
          {kind === "stairs" ? (
            <p className="self-end text-sm text-ink-3">
              Three steps, each {STAIR.rise * 100} cm high and {STAIR.tread * 100} cm deep.
            </p>
          ) : (
            <Slider
              label={SIZE[kind].label}
              value={sizes[kind]}
              min={SIZE[kind].min}
              max={SIZE[kind].max}
              step={SIZE[kind].step}
              onChange={(v) => {
                setSizes((s) => ({ ...s, [kind]: v }));
                reset();
              }}
              format={(v) => `${Math.round(v * 100)} cm`}
            />
          )}
          <div className="flex items-end gap-2">
            <VizButton variant="primary" disabled={play.playing} onClick={play.start}>
              Go
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
    >
      <div ref={play.ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label={`A ${who === "wheels" ? "wheeled" : "walking"} robot crossing a ${kind}`}>
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          {blocks.map((b, i) => (
            <g key={i}>
              <rect x={rnd(b.x)} y={rnd(b.y)} width={rnd(b.w)} height={rnd(b.h)} fill={C.surface2} />
              <rect x={rnd(b.x)} y={rnd(b.y)} width={rnd(b.w)} height={rnd(b.h)} fill={`url(#${ids.hatch})`} />
              <line x1={rnd(b.x)} x2={rnd(b.x + b.w)} y1={rnd(b.y)} y2={rnd(b.y)} stroke={C.ink2} strokeWidth={1.8} />
              {i > 0 && <line x1={rnd(b.x)} x2={rnd(b.x)} y1={rnd(b.y)} y2={bottom} stroke={C.ink2} strokeWidth={1.8} />}
              {i < blocks.length - 1 && t.gap && <line x1={rnd(b.x + b.w)} x2={rnd(b.x + b.w)} y1={rnd(b.y)} y2={bottom} stroke={C.ink2} strokeWidth={1.8} />}
            </g>
          ))}

          {/* the obstacle's size, dimensioned like a drawing */}
          {kind === "kerb" && (
            <Label x={X(OBSTACLE_X) + 56} y={Y(size) - 8} anchor="start" color={C.ink3} size={fs} mono>
              {Math.round(size * 100)} cm
            </Label>
          )}
          {kind === "gap" && t.gap && (
            <g>
              <line x1={X(t.gap.x0)} x2={X(t.gap.x1)} y1={H - 26} y2={H - 26} stroke={C.ink3} strokeWidth={1.2} />
              <line x1={X(t.gap.x0) + 4} x2={X(t.gap.x0) + 4} y1={H - 31} y2={H - 21} stroke={C.ink3} strokeWidth={1.2} />
              <line x1={X(t.gap.x1) - 4} x2={X(t.gap.x1) - 4} y1={H - 31} y2={H - 21} stroke={C.ink3} strokeWidth={1.2} />
              <Label x={X(t.gap.x1) + 8} y={H - 22} anchor="start" color={C.ink3} size={fs} mono>
                {Math.round(size * 100)} cm
              </Label>
            </g>
          )}

          {/* footholds the walking robot has used: it only needs these, not the ground in between */}
          {sim.kind === "legs" &&
            sim.footholds.slice(0, (frame as { placed: number }).placed).map((f, i) => (
              <circle key={i} cx={rnd(X(f.x))} cy={rnd(Y(f.y) + 5)} r={2.6} fill={C.signal} />
            ))}

          {sim.kind === "wheels" ? (
            <WheeledRobot {...sim.frames[idx]} />
          ) : (
            (() => {
              const f = sim.frames[idx];
              return (
                <g>
                  {f.targets.map((tg, i) =>
                    tg ? <circle key={i} cx={rnd(X(tg.x))} cy={rnd(Y(tg.y))} r={6} fill="none" stroke={C.signal} strokeWidth={2} strokeDasharray="3 3" /> : null,
                  )}
                  <LeggedRobot hips={f.hips} knees={f.knees} feet={f.feet} swinging={f.swinging} />
                </g>
              );
            })()
          )}

          {finished && !sim.outcome.ok && (
            <g>
              <circle
                cx={rnd(X(sim.kind === "wheels" ? sim.frames[idx].front.x : sim.frames[idx].hips[1].x) + 10)}
                cy={rnd(sim.kind === "wheels" ? Y(sim.frames[idx].front.y) : Y(sim.frames[idx].hips[1].y) + 20)}
                r={26}
                fill="none"
                stroke={C.b}
                strokeWidth={2}
                strokeDasharray="5 4"
              />
            </g>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
