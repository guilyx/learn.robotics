"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  Axes,
  Label,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { noiseSource } from "@/lib/data";
import { BOT, balanceStep, deg, rad, type BalState } from "./rolling";
import { BalanceBody } from "./BalanceBody";

/**
 * A two-wheeled balancing robot, side view. The controller sets the wheels' acceleration from
 * the tilt: a = Kp·θ + Kd·θ̇. Too little Kp and gravity wins; no Kd and it wobbles for ever.
 * A small seeded wobble (like a bumpy floor) keeps it honest.
 */

const W = 560;
const H = 392;
const DT = 1 / 240;
const GROUND = 196;
const SPX = 190; // px per metre in the side view
const BOT_X = 210; // the camera keeps the robot here
const WINDOW = 8; // seconds of plot
const PLOT = { x0: 70, x1: 540, y0: 330, y1: 228 };
const TILT_MAX = 30; // degrees shown on the plot
const FALLEN = rad(80);
const START: BalState = { x: 0, v: 0, th: rad(2), w: 0 };
const PUSH = 1.2; // rad/s added to the tilt rate by a shove
const SEED = 12;

type Sample = { t: number; th: number };

export function BalanceBot({ kp: kp0 = 20, kd: kd0 = 3, fixed = false }: { kp?: number; kd?: number; fixed?: boolean }) {
  const [kp, setKp] = useState(Number(kp0));
  const [kd, setKd] = useState(Number(kd0));
  const [s, setS] = useState<BalState>(START);
  const [t, setT] = useState(0);
  const [a, setA] = useState(0);
  const [hist, setHist] = useState<Sample[]>([{ t: 0, th: START.th }]);
  const [fellAt, setFellAt] = useState<number | null>(null);
  const [held, setHeld] = useState(fixed);
  const noise = useRef(noiseSource(SEED));
  const acc = useRef(0);
  const steps = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);

  const reset = () => {
    setS(START);
    setT(0);
    setA(0);
    setHist([{ t: 0, th: START.th }]);
    setFellAt(null);
    setHeld(fixed);
    noise.current = noiseSource(SEED);
    acc.current = 0;
    steps.current = 0;
  };

  useAnimationFrame((dt) => {
    acc.current += dt;
    let st = s;
    let tt = t;
    let aa = a;
    const add: Sample[] = [];
    let fell: number | null = null;
    while (acc.current >= DT) {
      acc.current -= DT;
      const r = balanceStep(st, fixed ? 0 : kp * st.th + kd * st.w, DT, noise.current.normal(0.4));
      st = r.s;
      aa = r.a;
      tt += DT;
      steps.current++;
      if (steps.current % 4 === 0) add.push({ t: tt, th: st.th });
      if (Math.abs(st.th) >= FALLEN) {
        st = { ...st, th: Math.sign(st.th) * FALLEN, w: 0, v: 0 };
        aa = 0;
        fell = tt;
        add.push({ t: tt, th: st.th });
        break;
      }
    }
    setS(st);
    setT(tt);
    setA(aa);
    if (add.length) setHist((h) => [...h.filter((p) => p.t > tt - WINDOW - 0.5), ...add]);
    if (fell !== null) setFellAt(fell);
  }, inView && !held && fellAt === null);

  const t0 = Math.max(0, t - WINDOW);
  const PX = scaleLinear([t0, t0 + WINDOW], [PLOT.x0, PLOT.x1]);
  const PY = scaleLinear([-TILT_MAX, TILT_MAX], [PLOT.y0, PLOT.y1]);
  const shown = hist.filter((p) => p.t >= t0);
  const line = shown
    .map((p, i) => `${i ? "L" : "M"}${PX(p.t).toFixed(1)} ${PY(Math.max(-TILT_MAX, Math.min(TILT_MAX, deg(p.th)))).toFixed(1)}`)
    .join(" ");

  // ground ticks every half metre, scrolling under the robot
  const ticks: number[] = [];
  for (let k = Math.floor((s.x - BOT_X / SPX) * 2) / 2; k <= s.x + (W - BOT_X) / SPX; k += 0.5) ticks.push(k);

  const status =
    fellAt !== null ? `fell over at ${fellAt.toFixed(2)} s` : held ? "held at 2°" : `${deg(s.th) >= 0 ? " " : ""}${deg(s.th).toFixed(1)}°`;

  return (
    <VizFrame
      title={fixed ? "Let it go" : "Keep it up"}
      hint={fixed ? "Press Let go" : "Tune the gains, then push it"}
      readouts={
        <>
          <Readout label={fellAt !== null || held ? "status" : "tilt"} value={status} color={fellAt !== null ? C.b : C.ink} big />
          <Readout label="wheel speed" value={`${s.v.toFixed(2)} m/s`} color={C.gradInk} />
          {!fixed && <Readout label="distance" value={`${s.x.toFixed(1)} m`} />}
        </>
      }
      controls={
        fixed ? (
          <div className="flex items-end gap-2">
            <VizButton variant="primary" onClick={() => setHeld(false)} disabled={!held}>
              Let go
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        ) : (
          <>
            <Slider label="Kp (react to tilt)" value={kp} min={0} max={40} step={1} onChange={setKp} format={(v) => v.toFixed(0)} />
            <Slider label="Kd (react to tilting speed)" value={kd} min={0} max={8} step={0.5} onChange={setKd} format={(v) => v.toFixed(1)} />
            <div className="flex items-end gap-2">
              <VizButton
                variant="primary"
                disabled={fellAt !== null}
                onClick={() => setS((x) => ({ ...x, w: x.w + PUSH }))}
              >
                Push
              </VizButton>
              <VizButton onClick={reset}>Reset</VizButton>
            </div>
          </>
        )
      }
      caption={
        fixed
          ? "Starts 2° from upright, with the motors switched off."
          : "The wheels accelerate (orange arrow) by Kp × tilt + Kd × tilting speed, with the tilt in radians. A push gives the top a shove forwards."
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A two-wheeled balancing robot from the side, with a plot of its tilt over time">
          {/* ground */}
          <line x1={0} x2={W} y1={GROUND} y2={GROUND} stroke={C.lineStrong} strokeWidth={2} />
          {ticks.map((k) => (
            <line key={k} x1={BOT_X + (k - s.x) * SPX} x2={BOT_X + (k - s.x) * SPX - 8} y1={GROUND} y2={GROUND + 9} stroke={C.lineStrong} />
          ))}
          {/* upright reference */}
          <line x1={BOT_X} x2={BOT_X} y1={GROUND - BOT.wheelR * SPX} y2={GROUND - 0.82 * SPX} stroke={C.a} strokeWidth={1.4} strokeDasharray="4 4" />
          <BalanceBody cx={BOT_X} ground={GROUND} k={SPX} th={s.th} x={s.x} label={fixed} />
          {Math.abs(a) > 0.4 && (
            <Arrow
              from={{ x: BOT_X, y: GROUND - BOT.wheelR * SPX }}
              to={{ x: BOT_X + a * 7, y: GROUND - BOT.wheelR * SPX }}
              color={C.signal}
              width={3}
              head={10}
            />
          )}

          {/* tilt over time */}
          <Axes x={PX} y={PY} yTicks={[-30, -15, 0, 15, 30]} xLabel="time (s)" yLabel="tilt (°)" format={(v) => String(Math.round(v))} />
          <line x1={PLOT.x0} x2={PLOT.x1} y1={PY(0)} y2={PY(0)} stroke={C.a} strokeWidth={1.4} strokeDasharray="5 4" />
          <path d={line} fill="none" stroke={C.ink} strokeWidth={2} />
          <Label x={PLOT.x1 - 4} y={PY(0) - 6} anchor="end" color={C.a} size={12}>
            upright
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
