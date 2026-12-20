"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  Label,
  Legend,
  Readout,
  RobotGlyph,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C, mix, withAlpha } from "@/lib/palette";
import { fuse, gaussPath, gaussPeak, normals } from "./estimation";

/**
 * A 1D Kalman filter you drive by hand. Predict: the robot is told to move 1 m, so its belief
 * shifts 1 m and widens (wheels slip). Measure: a range reading arrives and the belief is fused
 * with it, pulled towards it and narrowed. In "predict" mode only the first half exists, so the
 * belief just keeps spreading.
 */

const W = 560;
const H = 290;
const X = scaleLinear([-0.5, 10.5], [20, 540]);
const BASE = 192;
const TOP = 30;
const LANE = { top: 214, bottom: 244 };
const U = 1; // commanded move, m
const SLIP = normals(61, 400);
const MEAS = normals(62, 400);

type G = { mean: number; sigma: number };
type Phase =
  | { kind: "start" }
  | { kind: "predict"; before: G }
  | { kind: "update"; prior: G; z: number; zSigma: number; k: number };

type State = { truth: number; belief: G; phase: Phase; nP: number; nU: number; history: G[] };

function initial(mode: "predict" | "full"): State {
  return mode === "predict"
    ? { truth: 1, belief: { mean: 1, sigma: 0.1 }, phase: { kind: "start" }, nP: 0, nU: 0, history: [] }
    : { truth: 1, belief: { mean: 1.5, sigma: 0.5 }, phase: { kind: "start" }, nP: 0, nU: 0, history: [] };
}

export function Kalman1D({ mode = "full" }: { mode?: "predict" | "full" }) {
  const [qSigma, setQSigma] = useState(mode === "predict" ? 0.25 : 0.2);
  const [rSigma, setRSigma] = useState(0.3);
  const [s, setS] = useState<State>(() => initial(mode));
  const [auto, setAuto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const timer = useRef(0);
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11);
  const k = fs / 11;

  const canPredict = s.truth + U <= 9.6;
  const canMeasure = mode === "full";

  const predict = (st: State): State => {
    if (st.truth + U > 9.6) return st;
    const truth = st.truth + U + qSigma * SLIP[st.nP % SLIP.length];
    const belief = { mean: st.belief.mean + U, sigma: Math.sqrt(st.belief.sigma ** 2 + qSigma ** 2) };
    return { ...st, truth, belief, phase: { kind: "predict", before: st.belief }, nP: st.nP + 1, history: [...st.history, st.belief] };
  };
  const update = (st: State): State => {
    const z = st.truth + rSigma * MEAS[st.nU % MEAS.length];
    const f = fuse(st.belief.mean, st.belief.sigma, z, rSigma);
    return {
      ...st,
      belief: { mean: f.mean, sigma: f.sigma },
      phase: { kind: "update", prior: st.belief, z, zSigma: rSigma, k: f.k },
      nU: st.nU + 1,
    };
  };

  useAnimationFrame((dt) => {
    timer.current += Math.max(0, dt);
    if (timer.current < 0.9) return;
    timer.current = 0;
    if (mode === "full" && s.phase.kind === "predict") setS(update(s));
    else if (s.truth + U > 9.6) setAuto(false);
    else setS(predict(s));
  }, auto && inView);

  const reset = () => {
    setAuto(false);
    setS(initial(mode));
  };

  // Which curves are on screen, and a y scale that fits the tallest.
  const ph = s.phase;
  const shown: number[] = [s.belief.sigma];
  if (ph.kind === "predict") shown.push(ph.before.sigma);
  if (ph.kind === "update") shown.push(ph.prior.sigma, ph.zSigma);
  const ymax = mode === "predict" ? gaussPeak(0.1) * 1.12 : Math.max(...shown.map(gaussPeak)) * 1.12;
  const Y = scaleLinear([0, ymax], [BASE, TOP]);
  const curve = (g: G, closed = false) => gaussPath(g.mean, g.sigma, X, Y, -0.5, 10.5, closed, 200);
  const peakY = (g: G) => Math.max(TOP - 4, Y(gaussPeak(g.sigma)));

  const err = Math.abs(s.belief.mean - s.truth);
  // A belief that has only been predicted is drawn violet (uncertainty); after a measurement, orange.
  const beliefColour = ph.kind === "predict" ? C.violet : C.signal;

  return (
    <VizFrame
      title={mode === "predict" ? "Predict, predict, predict" : "Predict, then measure"}
      hint={mode === "predict" ? "Press Predict a few times" : "Predict, Measure, repeat"}
      readouts={
        <>
          <Readout
            label="belief"
            value={`${s.belief.mean.toFixed(2)} m ± ${s.belief.sigma.toFixed(2)} m`}
            color={beliefColour}
            big
          />
          {mode === "full" ? (
            <>
              <Readout label="gain K" value={ph.kind === "update" ? ph.k.toFixed(2) : "–"} color={ph.kind === "update" ? C.ink : C.ink3} />
              <Readout label="error" value={`${(err * 100).toFixed(0)} cm`} color={C.b} />
            </>
          ) : (
            <Readout label="moves" value={s.nP} />
          )}
        </>
      }
      controls={
        <>
          <Slider
            label="Motion noise per move (σ)"
            value={qSigma}
            min={0.05}
            max={0.5}
            step={0.05}
            onChange={setQSigma}
            format={(v) => `${v.toFixed(2)} m`}
            color={C.violet}
          />
          {mode === "full" && (
            <Slider
              label="Sensor noise (σ)"
              value={rSigma}
              min={0.05}
              max={1}
              step={0.05}
              onChange={setRSigma}
              format={(v) => `${v.toFixed(2)} m`}
              color={C.a}
            />
          )}
          <div className="flex flex-wrap items-end gap-2">
            <VizButton variant="primary" onClick={() => setS(predict)} disabled={!canPredict || auto}>
              Predict
            </VizButton>
            {canMeasure && (
              <VizButton variant="primary" onClick={() => setS(update)} disabled={auto}>
                Measure
              </VizButton>
            )}
            <VizButton
              onClick={() => {
                if (!canPredict && !auto) reset();
                timer.current = 0.6;
                setAuto((a) => !a);
              }}
            >
              {auto ? "Pause" : "Auto"}
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={
            mode === "predict"
              ? [
                  { color: C.signal, label: "starting belief", shape: "line" },
                  { color: C.violet, label: "belief after each move", shape: "line" },
                  { color: C.ink, label: "the real robot" },
                ]
              : [
                  { color: C.violet, label: "prediction", shape: "line" },
                  { color: C.a, label: "measurement", shape: "line" },
                  { color: C.signal, label: "belief", shape: "line" },
                  { color: C.ink, label: "the real robot" },
                ]
          }
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot on a track and its belief about where it is, drawn as bell curves">
          <g ref={fsRef} />
          {/* corridor */}
          <rect x={X(-0.5)} y={LANE.top} width={X(10.5) - X(-0.5)} height={LANE.bottom - LANE.top} fill={C.surface2} />
          <line x1={X(-0.5)} x2={X(10.5)} y1={LANE.top} y2={LANE.top} stroke={C.lineStrong} />
          <line x1={X(-0.5)} x2={X(10.5)} y1={LANE.bottom} y2={LANE.bottom} stroke={C.lineStrong} />
          {Array.from({ length: 11 }, (_, m) => (
            <g key={m}>
              <line x1={X(m)} x2={X(m)} y1={LANE.bottom} y2={LANE.bottom + 5} stroke={C.lineStrong} />
              <text x={X(m)} y={LANE.bottom + 6 + fs} textAnchor="middle" fontSize={fs} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                {m}
              </text>
            </g>
          ))}
          <text x={X(10.5)} y={LANE.bottom + 10 + 2 * fs} textAnchor="end" fontSize={fs} fill={C.ink3}>
            position (m)
          </text>
          <line x1={X(-0.5)} x2={X(10.5)} y1={BASE} y2={BASE} stroke={C.line} />

          {/* predict-only mode: every earlier belief stays as a ghost */}
          {mode === "predict" &&
            s.history.map((g, i) => (
              <path
                key={i}
                d={curve(g)}
                fill="none"
                stroke={i === 0 ? C.signal : mix(C.violet, 0.55)}
                strokeWidth={i === 0 ? 2 : 1.4}
              />
            ))}

          {ph.kind === "predict" && mode === "full" && (
            <path d={curve(ph.before)} fill="none" stroke={mix(C.signal, 0.5)} strokeWidth={1.6} strokeDasharray="4 4" />
          )}
          {ph.kind === "predict" && (
            <g>
              <Arrow
                from={{ x: X(ph.before.mean), y: BASE + 11 }}
                to={{ x: X(s.belief.mean), y: BASE + 11 }}
                color={C.grad}
                width={2.4}
              />
              <Label x={(X(ph.before.mean) + X(s.belief.mean)) / 2} y={BASE + 7} color={C.gradInk} size={11 * k} weight={600}>
                move 1 m
              </Label>
            </g>
          )}
          {ph.kind === "update" && (
            <g>
              <path d={curve(ph.prior)} fill="none" stroke={C.violet} strokeWidth={1.8} strokeDasharray="5 4" />
              <path d={gaussPath(ph.z, ph.zSigma, X, Y, -0.5, 10.5, true, 200)} fill={withAlpha(C.a, 0.1)} stroke="none" />
              <path d={gaussPath(ph.z, ph.zSigma, X, Y, -0.5, 10.5, false, 200)} fill="none" stroke={C.a} strokeWidth={2} />
              <line x1={X(ph.z)} x2={X(ph.z)} y1={LANE.top} y2={LANE.bottom} stroke={C.a} strokeWidth={2.4} />
              <Label x={X(ph.z)} y={LANE.top - 6} color={C.a} size={11 * k} weight={600}>
                z
              </Label>
            </g>
          )}

          {/* current belief */}
          <path
            d={curve(s.belief, true)}
            fill={withAlpha(beliefColour, 0.14)}
            stroke="none"
          />
          <path d={curve(s.belief)} fill="none" stroke={beliefColour} strokeWidth={2.6} />
          <line x1={X(s.belief.mean)} x2={X(s.belief.mean)} y1={peakY(s.belief)} y2={BASE} stroke={beliefColour} strokeWidth={1.2} strokeDasharray="2 3" />

          {/* the robot: truth in ink, the estimate as an orange ring */}
          <RobotGlyph x={X(s.truth)} y={(LANE.top + LANE.bottom) / 2} theta={0} r={9} />
          <RobotGlyph x={X(s.belief.mean)} y={(LANE.top + LANE.bottom) / 2} theta={0} r={9} variant="estimate" />
          {!canPredict && (
            <Label x={X(5)} y={TOP + 6} color={C.ink3} size={12 * k}>
              End of the track. Press Reset.
            </Label>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
