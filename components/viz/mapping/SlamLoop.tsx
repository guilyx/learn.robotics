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
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useReadableFontSize,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg, wrapAngle, type Pose } from "@/lib/sim";
import { SLAM_BLOCKS, SLAM_ROOM, SLAM_STEP, closeLoop, mapBlur, place, slamRun } from "./world";

/**
 * Mapping with drifting odometry. The robot drives one lap round a block and draws every scan where
 * its odometry says it is, so the map smears. Back at the start it recognises the place: closing the
 * loop spreads the end error evenly back along the path and the map snaps into shape.
 */

const W = 560;
const PX = 66;
const M = 16;
const H = 5 * PX + 2 * M;
const X = scaleLinear([0, 8], [M, M + 8 * PX]);
const Y = scaleLinear([0, 5], [M + 5 * PX, M]);
const SPEED = 1.4; // m/s
const SNAP = 1.2; // seconds for the loop-closure animation

const lerpPose = (a: Pose, b: Pose, u: number): Pose => ({
  x: a.x + (b.x - a.x) * u,
  y: a.y + (b.y - a.y) * u,
  theta: a.theta + wrapAngle(b.theta - a.theta) * u,
});
const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const poly = (ps: Pose[]) => ps.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ");

export function SlamLoop({ closable = true }: { closable?: boolean }) {
  const [drift, setDrift] = useState(1);
  const [dist, setDist] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [closed, setClosed] = useState(false);
  const [snap, setSnap] = useState(0); // 0 = odometry only, 1 = loop closed
  const [showTruth, setShowTruth] = useState<"show" | "hide">("show");
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12);

  const run = useMemo(() => slamRun(drift), [drift]);
  const n = run.odom.length - 1;
  const total = n * SLAM_STEP;
  const corrected = useMemo(() => closeLoop(run.odom, run.truth[n]), [run, n]);
  const idx = Math.max(0, Math.min(n, Math.round(dist / SLAM_STEP)));
  const done = idx === n;
  const u = ease(snap);

  useAnimationFrame((rawDt) => {
    // the first frame's dt can come out slightly negative; never run time backwards
    const dt = Math.max(0, rawDt);
    if (playing) {
      setDist((d) => {
        const v = d + SPEED * dt;
        if (v >= total) {
          setPlaying(false);
          return total;
        }
        return v;
      });
    }
    if (closed && snap < 1) setSnap((s) => Math.min(1, s + dt / SNAP));
  }, (playing || (closed && snap < 1)) && inView);

  const belief = (k: number) => (u > 0 ? lerpPose(run.odom[k], corrected[k], u) : run.odom[k]);
  const beliefPath = useMemo(() => {
    const ps: Pose[] = [];
    for (let k = 0; k <= idx; k += 5) ps.push(u > 0 ? lerpPose(run.odom[k], corrected[k], u) : run.odom[k]);
    ps.push(u > 0 ? lerpPose(run.odom[idx], corrected[idx], u) : run.odom[idx]);
    return poly(ps);
  }, [run, corrected, idx, u]);
  const truePath = useMemo(() => poly(run.truth.slice(0, idx + 1).filter((_, k) => k % 5 === 0 || k === idx)), [run, idx]);

  // every scan so far, drawn where the robot believes it took it
  const dots = useMemo(() => {
    const parts: string[] = [];
    run.scanAt.forEach((k, s) => {
      if (k > idx) return;
      const pose = u > 0 ? lerpPose(run.odom[k], corrected[k], u) : run.odom[k];
      for (const p of run.local[s]) {
        const w = place(pose, p);
        parts.push(`M${X(w.x).toFixed(1)} ${Y(w.y).toFixed(1)}h0.01`);
      }
    });
    return parts.join("");
  }, [run, corrected, idx, u]);

  const blur = useMemo(() => {
    const scansSoFar = { ...run, scanAt: run.scanAt.filter((k) => k <= idx) };
    const poses = run.odom.map((p, k) => (u > 0 ? lerpPose(p, corrected[k], u) : p));
    return mapBlur(scansSoFar, poses);
  }, [run, corrected, idx, u]);

  const est = belief(idx);
  const tru = run.truth[idx];
  const err = Math.hypot(est.x - tru.x, est.y - tru.y);
  const errTh = Math.abs(deg(wrapAngle(est.theta - tru.theta)));
  const start = run.odom[0];

  const drive = () => {
    setClosed(false);
    setSnap(0);
    if (done) setDist(0);
    if (reduced) {
      setDist(total);
      return;
    }
    setPlaying(true);
  };
  const reset = () => {
    setPlaying(false);
    setDist(0);
    setClosed(false);
    setSnap(0);
  };
  const close = () => {
    setClosed(true);
    if (reduced) setSnap(1);
  };

  return (
    <VizFrame
      title={closable ? "Closing the loop" : "Mapping with odometry only"}
      hint={closable ? (done && !closed ? "Back at the start: close the loop" : "Drive one lap") : "Drive one lap"}
      readouts={
        <>
          <Readout label="driven" value={`${(idx * SLAM_STEP).toFixed(1)} m`} />
          <Readout label="pose error" value={`${(err * 100).toFixed(0)} cm, ${errTh.toFixed(0)}°`} color={err > 0.1 ? C.b : C.ink2} />
          <Readout label="map blur" value={`${(blur * 100).toFixed(0)} cm`} color={blur > 0.1 ? C.b : C.good} big />
        </>
      }
      controls={
        <>
          <Slider
            label="Odometry drift"
            value={drift}
            min={0}
            max={2}
            step={0.25}
            onChange={(v) => {
              setDrift(v);
              setClosed(false);
              setSnap(0);
            }}
            format={(v) => (v === 0 ? "none" : `×${v.toFixed(2)}`)}
            color={C.b}
          />
          <Segmented
            label="The truth"
            options={[
              { value: "show", label: "Show" },
              { value: "hide", label: "Hide" },
            ]}
            value={showTruth}
            onChange={setShowTruth}
          />
          <div className="flex flex-wrap items-end gap-2">
            {playing ? (
              <VizButton variant="primary" onClick={() => setPlaying(false)}>
                Pause
              </VizButton>
            ) : (
              <VizButton variant={closable && done && !closed ? "ghost" : "primary"} onClick={drive}>
                {done ? "Drive again" : dist > 0 ? "Keep driving" : "Drive"}
              </VizButton>
            )}
            {closable && (
              <VizButton variant={done && !closed ? "primary" : "ghost"} onClick={close} disabled={!done || closed}>
                Close the loop
              </VizButton>
            )}
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "where the robot thinks it went", shape: "line" },
            { color: C.a, label: "scan points, drawn from there" },
            ...(showTruth === "show" ? [{ color: C.ink, label: "where it really went", shape: "line" as const }] : []),
          ]}
        />
      }
    >
      <div ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot mapping a loop with drifting odometry">
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          {showTruth === "show" && (
            <g opacity={0.55}>
              <rect {...worldRect(SLAM_ROOM, X, Y)} fill="none" stroke={C.ink2} strokeWidth={2} />
              {SLAM_BLOCKS.map((r, i) => (
                <Obstacle key={i} {...worldRect(r, X, Y)} hatchId={ids.hatch} />
              ))}
            </g>
          )}
          <path d={dots} stroke={C.a} strokeWidth={2.6} strokeLinecap="round" fill="none" />
          {showTruth === "show" && <path d={truePath} fill="none" stroke={C.ink} strokeWidth={1.5} strokeDasharray="4 4" />}
          <path d={beliefPath} fill="none" stroke={C.signal} strokeWidth={2.4} />
          {/* the loop closure: "this is the same place as the start" */}
          {closable && done && (
            <g>
              <line
                x1={X(est.x)}
                y1={Y(est.y)}
                x2={X(start.x)}
                y2={Y(start.y)}
                stroke={C.a}
                strokeWidth={2}
                strokeDasharray="3 4"
                opacity={closed ? 1 - u : 1}
              />
              {!closed && (
                <Label x={(X(est.x) + X(start.x)) / 2} y={Math.min(Y(est.y), Y(start.y)) - 16} color={C.a} weight={600} size={fs + 2}>
                  I&apos;ve been here
                </Label>
              )}
            </g>
          )}
          <circle cx={X(start.x)} cy={Y(start.y)} r={4} fill={C.signal} />
          {showTruth === "show" && <RobotGlyph x={X(tru.x)} y={Y(tru.y)} theta={tru.theta} r={10} />}
          <RobotGlyph x={X(est.x)} y={Y(est.y)} theta={est.theta} r={10} variant="estimate" />
        </svg>
      </div>
    </VizFrame>
  );
}
