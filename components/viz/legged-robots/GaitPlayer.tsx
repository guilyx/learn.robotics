"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Label,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useReadableFontSize,
  useSvgDrag,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { GAITS, HEX_LEGS, QUAD_LEGS, STRIDE, footInBody, rnd, stableFraction, supportAt, type GaitKey } from "./legged";
import { ComMark, pathD } from "./parts";

/**
 * A walking robot seen from above, stepping in the gait you choose, with its gait diagram
 * scrolling underneath: one bar per leg for the time its foot is on the ground. The blue
 * polygon is the support polygon right now; the bottom row says whether the centre of mass
 * is inside it.
 */

const W = 560;
const TOP_H = 210;
const PX = 300; // pixels per metre in the top view, the same on x and y
const CX = W / 2;
const CY = TOP_H / 2 + 2;
const TX = (x: number) => CX + x * PX;
const TY = (y: number) => CY - y * PX;
const BODY = { hx: 0.25, hy: 0.12 };
const CYCLES = 2; // cycles shown in the diagram

/** Intervals [a, b) inside one cycle where `on(u)` is true, sampled finely. */
function runs(on: (u: number) => boolean, n = 240): [number, number][] {
  const out: [number, number][] = [];
  let startU: number | null = null;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const v = i < n && on((i + 0.5) / n);
    if (v && startU === null) startU = u;
    if (!v && startU !== null) {
      out.push([startU, u]);
      startU = null;
    }
  }
  return out;
}

export function GaitPlayer({ gait = "walk" }: { gait?: GaitKey }) {
  const g0 = (gait in GAITS ? gait : "walk") as GaitKey;
  const [g, setG] = useState<GaitKey>(g0);
  const body = GAITS[g].body;
  const [duty, setDuty] = useState(GAITS[g0].duty);
  const [speed, setSpeed] = useState(0.3);
  const [u, setU] = useState(0.1);
  const [dist, setDist] = useState(0);
  const [playing, setPlaying] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const clipId = `gait-clip-${useId().replace(/:/g, "")}`;
  // the diagram's text stays readable on a phone: rows and label column grow with it
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11, 18);
  const LABEL_W = Math.round(fs * 2.6 + 12);
  const PER_CYCLE = (W - LABEL_W - 14) / CYCLES;
  const NOW_X = LABEL_W + PER_CYCLE * 0.5;
  const ROW = Math.round(Math.max(17, fs + 7));

  useEffect(() => setPlaying(!reduced), [reduced]);

  const L = body === "quad" ? QUAD_LEGS : HEX_LEGS;
  const offsets = GAITS[g].offsets;
  const freq = speed / STRIDE; // cycles per second

  useAnimationFrame((dt) => {
    setU((v) => v + dt * freq);
    setDist((d) => d + dt * speed);
  }, playing && inView);

  // drag the diagram sideways to scrub through time
  const lastX = useRef<number | null>(null);
  const scrub = useSvgDrag(
    svg,
    (p) => {
      if (lastX.current !== null) {
        const du = -(p.x - lastX.current) / PER_CYCLE;
        setU((v) => v + du);
        setDist((d) => d + du * STRIDE);
      }
      lastX.current = p.x;
      setPlaying(false);
    },
    () => (lastX.current = null),
  );

  const phase = ((u % 1) + 1) % 1;
  const now = supportAt(L, offsets, phase, duty);
  const inside = !!now.margin && now.margin.margin > 0;
  const frac = useMemo(() => stableFraction(L, offsets, duty), [L, offsets, duty]);
  const stanceRuns = useMemo(() => L.map((l) => runs((x) => footInBody(l, x, offsets[l.id], duty).stance)), [L, offsets, duty]);
  const stableRuns = useMemo(
    () => runs((x) => {
      const m = supportAt(L, offsets, x, duty).margin;
      return !!m && m.margin > 0;
    }),
    [L, offsets, duty],
  );

  const DIAG_TOP = TOP_H + 26;
  const rowsH = (L.length + 1) * ROW + 8;
  const H = DIAG_TOP + rowsH + 14 + fs;
  // diagram x for a phase value (cycles), relative to now
  const DX = (c: number) => NOW_X + (c - u) * PER_CYCLE;
  const c0 = Math.floor(u - 0.5) - 1;

  const bars = (r: [number, number][], y: number, h: number, fill: string, key: string) => {
    const out = [];
    for (let k = c0; k <= c0 + CYCLES + 2; k++)
      for (const [a, b] of r) {
        const x0 = DX(k + a);
        const x1 = DX(k + b);
        if (x1 < LABEL_W - 2 || x0 > W) continue;
        out.push(<rect key={`${key}${k}-${a}`} x={rnd(x0)} y={y} width={Math.max(0, rnd(x1 - x0))} height={h} fill={fill} />);
      }
    return out;
  };

  const gaitOptions = (body === "quad" ? (["walk", "trot", "pace", "bound", "gallop"] as GaitKey[]) : (["tripod", "wave"] as GaitKey[])).map((k) => ({
    value: k,
    label: GAITS[k].name,
  }));

  const pick = (k: GaitKey) => {
    setG(k);
    setDuty(GAITS[k].duty);
  };

  const hipOf = (id: string) => {
    const l = L.find((q) => q.id === id)!;
    return { x: l.x > 0.1 ? 0.2 : l.x < -0.1 ? -0.2 : 0, y: l.y > 0 ? BODY.hy : -BODY.hy };
  };

  return (
    <VizFrame
      title="Gaits"
      hint="Pick a gait; drag the diagram to scrub"
      readouts={
        <>
          <Readout label="feet down now" value={now.count} />
          <Readout label="duty factor" value={duty.toFixed(2)} />
          <Readout label="statically stable" value={`${Math.round(frac * 100)}% of the cycle`} color={frac > 0.999 ? C.good : frac > 0 ? C.gradInk : C.b} big />
        </>
      }
      controls={
        <>
          <Segmented
            label="Robot"
            options={[
              { value: "quad" as const, label: "Four legs" },
              { value: "hex" as const, label: "Six legs" },
            ]}
            value={body}
            onChange={(b) => pick(b === "quad" ? "walk" : "tripod")}
          />
          <div className="flex items-end gap-2">
            <VizButton onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</VizButton>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <Segmented label="Gait" options={gaitOptions} value={g} onChange={pick} />
          </div>
          <Slider label="Duty factor" value={duty} min={0.2} max={0.95} step={0.01} onChange={setDuty} format={(v) => v.toFixed(2)} />
          <Slider label="Speed" value={speed} min={0.1} max={0.9} step={0.05} onChange={setSpeed} format={(v) => `${v.toFixed(2)} m/s, ${(STRIDE / v).toFixed(2)} s a cycle`} color={C.grad} />

        </>
      }
      caption={
        body === "quad"
          ? "L and R are left and right, F and H are front and hind. A bar means that foot is on the ground; the duty factor is the fraction of the cycle each foot is down. The bottom row is blue while the centre of mass is inside the support polygon, crimson while it's outside."
          : "L and R are left and right, 1 to 3 run from front to hind. A bar means that foot is on the ground. The bottom row is blue while the centre of mass is inside the support polygon, crimson while it's outside."
      }
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label={`A ${body === "quad" ? "four" : "six"}-legged robot walking with a ${GAITS[g].name.toLowerCase()} gait, and its gait diagram`}>
          <defs>
            <clipPath id={clipId}>
              <rect x={LABEL_W} y={0} width={W - LABEL_W - 6} height={H} />
            </clipPath>
          </defs>
          {/* ground grid, scrolling as the robot walks */}
          {Array.from({ length: 22 }, (_, i) => {
            const x = (i - 11) * 0.1 - (((dist % 0.1) + 0.1) % 0.1);
            return <line key={i} x1={rnd(TX(x))} x2={rnd(TX(x))} y1={0} y2={TOP_H} stroke={C.line} />;
          })}
          {[-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map((y) => (
            <line key={`h${y}`} y1={rnd(TY(y))} y2={rnd(TY(y))} x1={0} x2={W} stroke={C.line} />
          ))}

          {/* support polygon */}
          {now.hull.length >= 3 && (
            <path d={pathD(now.hull.map((p) => ({ x: TX(p.x), y: TY(p.y) })), true)} fill={mix(C.a, 0.16)} stroke={C.a} strokeWidth={2} strokeLinejoin="round" />
          )}
          {now.hull.length === 2 && (
            <line x1={rnd(TX(now.hull[0].x))} y1={rnd(TY(now.hull[0].y))} x2={rnd(TX(now.hull[1].x))} y2={rnd(TY(now.hull[1].y))} stroke={C.a} strokeWidth={3} strokeLinecap="round" />
          )}

          {/* legs */}
          {now.feet.map((f) => {
            const h = hipOf(f.leg.id);
            return (
              <line
                key={`l${f.leg.id}`}
                x1={rnd(TX(h.x))}
                y1={rnd(TY(h.y))}
                x2={rnd(TX(f.x))}
                y2={rnd(TY(f.y))}
                stroke={f.stance ? C.ink : C.ink3}
                strokeWidth={f.stance ? 4 : 3}
                strokeLinecap="round"
              />
            );
          })}
          <rect x={TX(-BODY.hx)} y={TY(BODY.hy)} width={2 * BODY.hx * PX} height={2 * BODY.hy * PX} rx={12} fill={mix(C.surface, 0.85, "transparent")} stroke={C.ink} strokeWidth={2.4} />
          <line x1={TX(BODY.hx - 0.05)} x2={TX(BODY.hx + 0.03)} y1={CY} y2={CY} stroke={C.ink} strokeWidth={2.4} strokeLinecap="round" />
          <ComMark x={CX} y={CY} r={8} color={inside ? C.ink : C.b} />
          {now.feet.map((f) =>
            f.stance ? (
              <circle key={`f${f.leg.id}`} cx={rnd(TX(f.x))} cy={rnd(TY(f.y))} r={8} fill={C.ink} stroke={C.surface} strokeWidth={2} />
            ) : (
              <circle key={`f${f.leg.id}`} cx={rnd(TX(f.x))} cy={rnd(TY(f.y))} r={rnd(7 + 4 * f.lift)} fill={C.surface} stroke={C.ink3} strokeWidth={2} strokeDasharray="3 3" />
            ),
          )}
          {now.feet.map((f) => (
            <Label
              key={`t${f.leg.id}`}
              x={TX(f.leg.x) + (f.leg.x > 0.1 ? 26 : f.leg.x < -0.1 ? -26 : 30)}
              y={TY(f.leg.y) + (Math.abs(f.leg.x) < 0.1 ? fs * 0.36 : f.leg.y > 0 ? -12 : 8 + fs * 0.75)}
              anchor={Math.abs(f.leg.x) < 0.1 ? "start" : "middle"}
              color={C.ink3}
              size={fs}
              mono
            >
              {f.leg.id}
            </Label>
          ))}
          {/* walking direction */}
          <line x1={W - 64} x2={W - 22} y1={18} y2={18} stroke={C.grad} strokeWidth={3} strokeLinecap="round" />
          <path d={`M${W - 14} 18 L${W - 24} 12 L${W - 24} 24 Z`} fill={C.grad} />

          {/* gait diagram */}
          <line x1={0} x2={W} y1={TOP_H + 8} y2={TOP_H + 8} stroke={C.line} />
          <g {...scrub.handlers}>
            <rect x={LABEL_W} y={DIAG_TOP - 6} width={W - LABEL_W} height={rowsH + 8} fill="transparent" />
            {L.map((l, i) => (
              <g key={l.id}>
                <rect x={LABEL_W} y={DIAG_TOP + i * ROW} width={W - LABEL_W - 6} height={ROW - 5} fill={C.surface2} />
                <g clipPath={`url(#${clipId})`}>{bars(stanceRuns[i], DIAG_TOP + i * ROW, ROW - 5, C.ink2, l.id)}</g>
                <text x={LABEL_W - 8} y={DIAG_TOP + i * ROW + (ROW - 5) / 2 + fs * 0.36} textAnchor="end" fontSize={fs} fontFamily="var(--font-geist-mono), monospace" fill={C.ink2}>
                  {l.id}
                </text>
              </g>
            ))}
            {(() => {
              const y = DIAG_TOP + L.length * ROW + 4;
              return (
                <g>
                  <rect x={LABEL_W} y={y} width={W - LABEL_W - 6} height={ROW - 5} fill={mix(C.b, 0.5)} />
                  <g clipPath={`url(#${clipId})`}>{bars(stableRuns, y, ROW - 5, mix(C.a, 0.5), "s")}</g>
                  <text x={LABEL_W - 8} y={y + (ROW - 5) / 2 + fs * 0.36} textAnchor="end" fontSize={fs} fill={C.ink2}>
                    CoM
                  </text>
                </g>
              );
            })()}
            {/* cycle boundaries */}
            <g clipPath={`url(#${clipId})`}>
              {Array.from({ length: CYCLES + 3 }, (_, i) => c0 + i).map((k) => (
                <line key={`c${k}`} x1={rnd(DX(k))} x2={rnd(DX(k))} y1={DIAG_TOP - 4} y2={DIAG_TOP + rowsH} stroke={C.lineStrong} strokeDasharray="2 3" />
              ))}
            </g>
            <line x1={NOW_X} x2={NOW_X} y1={DIAG_TOP - 8} y2={DIAG_TOP + rowsH + 2} stroke={C.signal} strokeWidth={2.4} />
          </g>
          <g ref={fsRef}>
            <Label x={NOW_X} y={DIAG_TOP + rowsH + 6 + fs} color={C.signal} size={fs} weight={600}>
              now
            </Label>
          </g>
        </svg>
      </div>
    </VizFrame>
  );
}
