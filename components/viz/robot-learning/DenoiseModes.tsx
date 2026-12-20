"use client";

import { useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Legend,
  Obstacle,
  Readout,
  RobotGlyph,
  Segmented,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useReadableFontSize,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { AVERAGE, BOX, DEMOS, LENGTH, SIGMAS, XS, sample, side } from "./denoise";

/**
 * Two ways to learn from demonstrations that disagree. Averaging them drives into the box.
 * A diffusion policy starts from a random path and removes noise step by step, ending on one of
 * the ways round. Same scale on x and y.
 */

const W = 560;
const PXM = 82;
const X = scaleLinear([0, LENGTH], [W / 2 - 3 * PXM, W / 2 + 3 * PXM]);
const Y = scaleLinear([-1.6, 1.6], [16 + 3.2 * PXM, 16]);
const H = 16 + 3.2 * PXM + 16;
const STEP_TIME = 0.07; // s per denoising step in the animation

const clampY = (v: number) => Math.max(-1.75, Math.min(1.75, v));
const toPath = (ys: number[]) => ys.map((y, j) => `${j ? "L" : "M"}${X(XS[j]).toFixed(1)} ${Y(clampY(y)).toFixed(1)}`).join(" ");

export function DenoiseModes({ initial = "average" }: { initial?: "average" | "diffusion" }) {
  const [mode, setMode] = useState<"average" | "diffusion">(initial);
  const [seed, setSeed] = useState(1);
  const [k, setK] = useState(SIGMAS.length); // denoising step shown
  const [running, setRunning] = useState(false);
  const [tally, setTally] = useState({ left: 0, right: 0, box: 0 });
  const [sampled, setSampled] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();
  const acc = useRef(0);
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11, 16);

  const steps = sample(100 + seed);
  const final = steps[steps.length - 1];

  useAnimationFrame((dt) => {
    acc.current += dt;
    if (acc.current < STEP_TIME) return;
    acc.current = 0;
    setK((v) => {
      if (v + 1 >= steps.length - 1) {
        setRunning(false);
        const s = side(final);
        setTally((t) => ({ ...t, [s]: t[s] + 1 }));
        return steps.length - 1;
      }
      return v + 1;
    });
  }, running && inView);

  const draw = () => {
    setSampled(true);
    const next = seed + 1;
    setSeed(next);
    if (reduced) {
      const st = sample(100 + next);
      const s = side(st[st.length - 1]);
      setTally((t) => ({ ...t, [s]: t[s] + 1 }));
      setK(st.length - 1);
      return;
    }
    setK(0);
    acc.current = 0;
    setRunning(true);
  };

  const hidden = mode === "diffusion" && !sampled;
  const shown = mode === "average" ? AVERAGE : steps[Math.min(k, steps.length - 1)];
  const done = mode === "average" || k >= steps.length - 1;
  const where = side(shown);
  const noise = mode === "diffusion" ? SIGMAS[Math.min(k, SIGMAS.length - 1)] : 0;
  const pathColor = done ? C.signal : mix(C.violet, Math.max(0.35, Math.min(1, noise)), C.signal);

  return (
    <VizFrame
      title="Ten demos, two ways round"
      hint={mode === "average" ? "Then switch to diffusion" : "Press Sample a few times"}
      readouts={
        <>
          <Readout
            label="this path"
            value={hidden ? "press Sample" : !done ? `denoising… step ${k} of ${SIGMAS.length}` : where === "box" ? "drives into the box" : `goes round on the ${where}`}
            color={hidden ? C.ink3 : !done ? C.violet : where === "box" ? C.b : C.good}
            big
          />
          {mode === "diffusion" && (
            <Readout label="samples so far" value={`${tally.left} left · ${tally.right} right · ${tally.box} into the box`} />
          )}
        </>
      }
      controls={
        <>
          <Segmented
            label="Policy"
            options={[
              { value: "average", label: "Average the demos" },
              { value: "diffusion", label: "Diffusion policy" },
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v);
              setRunning(false);
              setK(SIGMAS.length);
            }}
          />
          {mode === "diffusion" && (
            <div className="flex items-end gap-2">
              <VizButton variant="primary" onClick={draw} disabled={running}>
                Sample a path
              </VizButton>
            </div>
          )}
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "demonstrations", shape: "line" },
            { color: C.violet, label: "noisy path", shape: "line" },
            { color: C.signal, label: "the policy's path", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Demonstrations passing a box on both sides, and the path a policy picks">
          <HatchDefs id={ids.hatch} />
          <rect x={X(0)} y={Y(1.6)} width={X(LENGTH) - X(0)} height={Y(-1.6) - Y(1.6)} fill={C.surface} stroke={C.lineStrong} />
          <Obstacle {...worldRect(BOX, X, Y)} hatchId={ids.hatch} />
          {DEMOS.map((d, i) => (
            <path key={i} d={toPath(d)} fill="none" stroke={C.a} strokeWidth={1.4} opacity={0.5} />
          ))}
          {mode === "diffusion" &&
            !done &&
            steps.slice(Math.max(0, k - 4), k).map((s, i) => <path key={i} d={toPath(s)} fill="none" stroke={C.violet} strokeWidth={1} opacity={0.15 + 0.08 * i} />)}
          {!hidden && <path d={toPath(shown)} fill="none" stroke={pathColor} strokeWidth={3} strokeLinejoin="round" />}
          {done && where === "box" && (
            <circle cx={X(BOX.x0) - 2} cy={Y(0)} r={20} fill="none" stroke={C.b} strokeWidth={2.2} strokeDasharray="4 4" />
          )}
          <RobotGlyph x={X(0) + 16} y={Y(0)} theta={0} r={12} />
          <g ref={fsRef}>
            <Label x={X(0) + 8} y={Y(1.6) + fs + 6} anchor="start" color={C.ink3} size={fs}>
              start
            </Label>
            <Label x={X(LENGTH) - 8} y={Y(1.6) + fs + 6} anchor="end" color={C.ink3} size={fs}>
              goal
            </Label>
            <circle cx={X(LENGTH) - 10} cy={Y(0)} r={6} fill={C.a} />
            {mode === "average" && (
              <Label x={X(0.45)} y={Y(0) + fs + 8} anchor="start" color={C.signal} size={fs} weight={600}>
                the average
              </Label>
            )}
          </g>
        </svg>
      </div>
    </VizFrame>
  );
}
