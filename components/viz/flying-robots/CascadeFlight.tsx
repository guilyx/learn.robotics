"use client";

import { useEffect, useRef, useState } from "react";
import {
  Arrow,
  Axes,
  Label,
  Legend,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgDrag,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { QuadSide } from "./parts";
import { G, cascade, planarStep, toDeg, type PState } from "./flight";

/**
 * A planar quadrotor, seen from the front, flown by a cascade: the outer loop turns position error
 * into a tilt and a thrust, the inner loop turns tilt error into a torque. Drag the target. Slow
 * the inner loop down and the craft swings past the target, back and forth.
 */

const W = 560;
const H = 410;
const PPM = 544 / 9.7; // pixels per metre, the same on both axes
const Y = scaleLinear([-0.3, 9.4], [8, 552]);
const Z0 = 262;
const Z = (z: number) => Z0 - z * PPM;
const Zinv = (py: number) => (Z0 - py) / PPM;
const A = { y: 2, z: 2 };
const B = { y: 6, z: 2.5 };
const DT = 0.002;
const WINDOW = 6; // seconds shown in the tilt chart
const TX = scaleLinear([-WINDOW, 0], [52, W - 26]);
const TY = scaleLinear([-40, 40], [378, 296]);

type Sample = { t: number; y: number; z: number; phi: number; phiRef: number };

const start = (): PState => ({ y: A.y, z: A.z, phi: 0, vy: 0, vz: 0, omega: 0 });

export function CascadeFlight({ initialInner = 12, initialOuter = 2 }: { initialInner?: number; initialOuter?: number }) {
  const [wIn, setWIn] = useState(Number(initialInner));
  const [wOut, setWOut] = useState(Number(initialOuter));
  const [target, setTarget] = useState(A);
  const reduced = usePrefersReducedMotion();
  const [playing, setPlaying] = useState(true);
  const [, setTick] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const inView = useInView(ref);

  const sim = useRef({
    s: start(),
    t: 0,
    acc: 0,
    phiRef: 0,
    T: G,
    hist: [] as Sample[],
    lastSample: -1,
    changedAt: 0,
    enteredAt: null as number | null,
    status: "ok" as "ok" | "crashed" | "away",
  });

  useEffect(() => {
    if (reduced) setPlaying(false);
  }, [reduced]);

  const retarget = (p: { y: number; z: number }) => {
    setTarget(p);
    sim.current.changedAt = sim.current.t;
    sim.current.enteredAt = null;
  };

  const reset = () => {
    sim.current = { ...sim.current, s: start(), t: 0, acc: 0, phiRef: 0, T: G, hist: [], lastSample: -1, changedAt: 0, enteredAt: null, status: "ok" };
    setTarget(A);
    setTick((k) => k + 1);
  };

  useAnimationFrame((dt) => {
    const m = sim.current;
    if (m.status !== "ok") return;
    m.acc += dt;
    while (m.acc >= DT) {
      m.acc -= DT;
      const c = cascade(m.s, target, wOut, wIn);
      m.s = planarStep(m.s, c.T, c.tau, DT);
      m.phiRef = c.phiRef;
      m.T = c.T;
      m.t += DT;
      if (m.t - m.lastSample >= 0.02) {
        m.lastSample = m.t;
        m.hist.push({ t: m.t, y: m.s.y, z: m.s.z, phi: m.s.phi, phiRef: c.phiRef });
        while (m.hist.length && m.hist[0].t < m.t - WINDOW) m.hist.shift();
      }
      const d = Math.hypot(m.s.y - target.y, m.s.z - target.z);
      const speed = Math.hypot(m.s.vy, m.s.vz);
      if (d < 0.1 && speed < 0.2) {
        if (m.enteredAt === null) m.enteredAt = m.t;
      } else m.enteredAt = null;
      if (m.s.z < 0.15 || Math.abs(m.s.phi) > 1.4) {
        m.status = "crashed";
        m.s = { ...m.s, z: Math.max(0.15, m.s.z), phi: 0 };
        break;
      }
      if (m.s.y < -0.3 || m.s.y > 9.4 || m.s.z > 4.6) {
        m.status = "away";
        break;
      }
    }
    setTick((k) => k + 1);
  }, playing && inView);

  const drag = useSvgDrag(svgRef, (p) => {
    retarget({ y: Math.max(0.5, Math.min(8.8, Y.invert(p.x))), z: Math.max(0.6, Math.min(4.2, Zinv(p.y))) });
  });

  const m = sim.current;
  const s = m.s;
  const since = m.t - m.changedAt;
  const settled = m.enteredAt !== null && m.t - m.enteredAt > 1;
  const atStart = m.changedAt === 0 && Math.hypot(target.y - A.y, target.z - A.z) < 1e-6;
  let status: { text: string; color: string };
  if (m.status === "crashed") status = { text: "hit the ground", color: C.b };
  else if (m.status === "away") status = { text: "flew out of view", color: C.b };
  else if (atStart) status = { text: "hovering", color: C.ink3 };
  else if (settled) status = { text: `settled in ${(m.enteredAt! - m.changedAt).toFixed(1)} s`, color: C.good };
  else if (since > 8) status = { text: "still swinging", color: C.b };
  else status = { text: "on its way", color: C.ink };

  const trail = m.hist.filter((h) => h.t > m.t - 4);
  const thrustLen = (m.T / G) * 40;
  const tip = { x: Y(s.y) - Math.sin(s.phi) * thrustLen, y: Z(s.z) - Math.cos(s.phi) * thrustLen };
  const line = (key: "phi" | "phiRef") =>
    m.hist.map((h, i) => `${i ? "L" : "M"}${TX(h.t - m.t).toFixed(1)} ${TY(Math.max(-40, Math.min(40, -toDeg(h[key])))).toFixed(1)}`).join(" ");

  return (
    <VizFrame
      title="Two loops fly one quadrotor"
      hint="Drag the target, or press Hop"
      readouts={
        <>
          <Readout label="tilt loop is" value={`${(wIn / wOut).toFixed(1)}× faster`} color={wIn / wOut >= 4 ? C.good : wIn / wOut >= 2.5 ? C.gradInk : C.b} />
          <Readout label="status" value={status.text} color={status.color} big />
        </>
      }
      controls={
        <>
          <Slider label="Position loop speed (outer)" value={wOut} min={0.5} max={3} step={0.25} onChange={setWOut} format={(v) => `${v.toFixed(2)} rad/s`} />
          <Slider label="Tilt loop speed (inner)" value={wIn} min={2} max={20} step={1} onChange={setWIn} format={(v) => `${v.toFixed(0)} rad/s`} />
          <div className="flex flex-wrap items-end gap-2">
            <VizButton
              variant="primary"
              disabled={m.status !== "ok"}
              onClick={() => {
                retarget(Math.abs(target.y - B.y) < 1e-6 && Math.abs(target.z - B.z) < 1e-6 ? A : B);
                setPlaying(true);
              }}
            >
              Hop
            </VizButton>
            <VizButton onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "target" },
            { color: C.signal, label: "tilt the outer loop asks for (dashed)", shape: "line" },
            { color: C.ink, label: "actual tilt", shape: "line" },
            { color: C.signal, label: "thrust", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A quadrotor seen from the front flying to a target, with a chart of its tilt">
          {/* grid and ground */}
          {Array.from({ length: 10 }, (_, i) => i).map((g) => (
            <line key={`v${g}`} x1={Y(g)} x2={Y(g)} y1={Z(4.6)} y2={Z(0)} stroke={C.line} />
          ))}
          {[1, 2, 3, 4].map((g) => (
            <line key={`h${g}`} x1={Y(-0.3)} x2={Y(9.4)} y1={Z(g)} y2={Z(g)} stroke={C.line} />
          ))}
          <rect x={Y(-0.3)} y={Z(0)} width={Y(9.4) - Y(-0.3)} height={10} fill={C.surface2} />
          <line x1={Y(-0.3)} x2={Y(9.4)} y1={Z(0)} y2={Z(0)} stroke={C.ink3} strokeWidth={1.5} />
          <Label x={Y(9.3)} y={Z(0) - 6} anchor="end" size={11} color={C.ink3}>
            1 m grid
          </Label>

          {/* trail */}
          <path d={trail.map((h, i) => `${i ? "L" : "M"}${Y(h.y).toFixed(1)} ${Z(h.z).toFixed(1)}`).join(" ")} fill="none" stroke={C.signal} strokeWidth={2} strokeOpacity={0.5} />

          {/* target */}
          <g {...drag.handlers}>
            <circle cx={Y(target.y)} cy={Z(target.z)} r={18} fill={C.a} fillOpacity={0.1} stroke={C.a} strokeWidth={2} />
            <line x1={Y(target.y) - 8} x2={Y(target.y) + 8} y1={Z(target.z)} y2={Z(target.z)} stroke={C.a} strokeWidth={2} />
            <line x1={Y(target.y)} x2={Y(target.y)} y1={Z(target.z) - 8} y2={Z(target.z) + 8} stroke={C.a} strokeWidth={2} />
          </g>

          {/* craft */}
          <QuadSide x={Y(s.y)} y={Z(s.z)} phi={m.phiRef} span={24} variant="command" />
          <Arrow from={{ x: Y(s.y), y: Z(s.z) }} to={tip} color={C.signal} width={2.6} head={9} />
          <QuadSide x={Y(s.y)} y={Z(s.z)} phi={s.phi} span={24} />

          {/* tilt chart */}
          <Axes x={TX} y={TY} xTicks={[-6, -4, -2, 0]} yTicks={[-30, 0, 30]} xFormat={(v) => (v === 0 ? "now" : `${v} s`)} yFormat={(v) => `${v}°`} />
          <Label x={52} y={TY(40) - 6} anchor="start" size={12} color={C.ink2}>
            Tilt (+ = leaning right)
          </Label>
          <path d={line("phiRef")} fill="none" stroke={C.signal} strokeWidth={2} strokeDasharray="5 4" />
          <path d={line("phi")} fill="none" stroke={C.ink} strokeWidth={2} />
        </svg>
      </div>
    </VizFrame>
  );
}
