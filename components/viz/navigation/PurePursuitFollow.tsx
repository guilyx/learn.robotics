"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  Legend,
  Readout,
  RobotGlyph,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { GoalTarget, polyline } from "./parts";
import { filletPolyline, pursuit, simulatePursuit, PURSUIT_DEFAULTS } from "./nav";

/**
 * A differential-drive robot follows a planned path with pure pursuit. The lookahead distance L
 * is the only knob: short and it snaps back and wiggles, long and it cuts the corners.
 * The controller runs 10 times a second and the motors take about 0.2 s to reach a new turn rate.
 */

export const FOLLOW_CORNERS = [
  { x: 0.5, y: 0.8 },
  { x: 3.4, y: 0.8 },
  { x: 3.4, y: 3.0 },
  { x: 6.0, y: 3.0 },
  { x: 8.4, y: 0.9 },
];
export const FOLLOW_PATH = filletPolyline(FOLLOW_CORNERS, 0.25, 0.02);
export const FOLLOW_START = { x: 0.5, y: 0.45, theta: 0 };
export const FOLLOW_CFG = { ...PURSUIT_DEFAULTS, lag: 0.2, period: 0.1 };

const W = 560;
const PX = 60;
const FW = 9;
const FH = 3.6;
const X = scaleLinear([0, FW], [(W - FW * PX) / 2, (W + FW * PX) / 2]);
const Y = scaleLinear([0, FH], [8 + FH * PX, 8]);
const T_MAX = 21;
const PT = scaleLinear([0, T_MAX], [80, W - 14]);
const PE = scaleLinear([-0.6, 0.6], [FH * PX + 150, FH * PX + 44]);
const H = FH * PX + 208;

export function PurePursuitFollow({ initialL = 0.8 }: { initialL?: number }) {
  const [L, setL] = useState(Number(initialL));
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const clipId = `${useSvgIds().hatch}-world`;

  const run = useMemo(() => simulatePursuit(FOLLOW_PATH, L, FOLLOW_START, FOLLOW_CFG), [L]);
  const s = run.samples;
  const end = s[s.length - 1].t;
  const mean = s.reduce((a, q) => a + Math.abs(q.cte), 0) / s.length;

  useAnimationFrame((dt) => setT((v) => (v + 1.5 * dt > end + 1.5 ? 0 : v + 1.5 * dt)), playing && inView && !reduced);

  // With reduced motion, show the whole run at once instead of animating it.
  const shownT = reduced ? end : Math.min(t, end);
  const k = Math.max(0, Math.min(s.length - 1, Math.round((shownT / end) * (s.length - 1))));
  const here = s[k];
  const trail = s.slice(0, k + 1);
  const g = pursuit(here, { x: here.cx, y: here.cy });
  const arcLen = Math.abs(g.kappa) < 1e-4 ? g.Ld : (2 * g.alpha) / g.kappa;
  const arc = Array.from({ length: 41 }, (_, i) => {
    const u = (i / 40) * arcLen;
    const lx = Math.abs(g.kappa) < 1e-4 ? u : Math.sin(g.kappa * u) / g.kappa;
    const ly = Math.abs(g.kappa) < 1e-4 ? 0 : (1 - Math.cos(g.kappa * u)) / g.kappa;
    const c = Math.cos(here.theta);
    const sn = Math.sin(here.theta);
    return { x: X(here.x + c * lx - sn * ly), y: Y(here.y + sn * lx + c * ly) };
  });

  return (
    <VizFrame
      title="Pure pursuit on a planned path"
      hint="Change the lookahead distance"
      readouts={
        <>
          <Readout label="lookahead L" value={`${L.toFixed(1)} m`} color={C.a} />
          <Readout label="average error" value={`${(mean * 100).toFixed(1)} cm`} color={C.b} big />
          <Readout label="time to finish" value={`${end.toFixed(1)} s`} color={C.ink} />
        </>
      }
      controls={
        <>
          <Slider
            label="Lookahead distance L"
            value={L}
            min={0.2}
            max={1.6}
            step={0.1}
            onChange={(v) => {
              setL(v);
              setT(0);
            }}
            format={(v) => `${v.toFixed(1)} m`}
            color={C.a}
          />
          <div className="flex items-end gap-2">
            <VizButton onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</VizButton>
            <VizButton onClick={() => setT(0)}>Restart</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "planned path", shape: "line" },
            { color: C.ink, label: "where the robot drove", shape: "line" },
            { color: C.a, label: "lookahead point" },
            { color: C.b, label: "cross-track error", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot following a path with corners using pure pursuit, and a plot of its cross-track error over time">
          <rect x={X(0)} y={Y(FH)} width={FW * PX} height={FH * PX} fill={C.surface} stroke={C.line} />
          {Array.from({ length: 9 }, (_, i) => (
            <line key={`gx${i}`} x1={X(i + 1)} x2={X(i + 1)} y1={Y(0)} y2={Y(FH)} stroke={C.line} strokeWidth={0.6} />
          ))}
          {Array.from({ length: 3 }, (_, i) => (
            <line key={`gy${i}`} y1={Y(i + 1)} y2={Y(i + 1)} x1={X(0)} x2={X(FW)} stroke={C.line} strokeWidth={0.6} />
          ))}
          <path d={polyline(FOLLOW_PATH.map((p) => ({ x: X(p.x), y: Y(p.y) })))} fill="none" stroke={mix(C.signal, 0.55)} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
          <GoalTarget x={X(FOLLOW_PATH[FOLLOW_PATH.length - 1].x)} y={Y(FOLLOW_PATH[FOLLOW_PATH.length - 1].y)} r={8} />
          <path d={polyline(trail.map((p) => ({ x: X(p.x), y: Y(p.y) })))} fill="none" stroke={C.ink} strokeWidth={1.8} strokeLinejoin="round" />
          {/* lookahead circle, arc and point */}
          <defs>
            <clipPath id={clipId}>
              <rect x={X(0)} y={Y(FH)} width={FW * PX} height={FH * PX} />
            </clipPath>
          </defs>
          <circle cx={X(here.x)} cy={Y(here.y)} r={L * PX} fill="none" stroke={C.a} strokeWidth={1} strokeDasharray="3 4" clipPath={`url(#${clipId})`} />
          <path d={polyline(arc)} fill="none" stroke={C.signal} strokeWidth={2.6} strokeLinecap="round" />
          <circle cx={X(here.cx)} cy={Y(here.cy)} r={5.5} fill={C.a} stroke={C.surface} strokeWidth={1.5} />
          <RobotGlyph x={X(here.x)} y={Y(here.y)} theta={here.theta} r={11} />

          {/* cross-track error over time */}
          <Axes x={PT} y={PE} xTicks={[0, 5, 10, 15, 20]} yTicks={[-0.6, -0.3, 0, 0.3, 0.6]} xLabel="Time (s)" yLabel="Error (m)" />
          <line x1={PT(0)} x2={PT(T_MAX)} y1={PE(0)} y2={PE(0)} stroke={C.ink3} strokeWidth={1} />
          <path
            d={polyline(trail.map((p) => ({ x: PT(p.t), y: PE(Math.max(-0.6, Math.min(0.6, p.cte))) })))}
            fill="none"
            stroke={C.b}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <circle cx={PT(here.t)} cy={PE(Math.max(-0.6, Math.min(0.6, here.cte)))} r={4} fill={C.b} stroke={C.surface} strokeWidth={1.2} />
        </svg>
      </div>
    </VizFrame>
  );
}
