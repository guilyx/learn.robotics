"use client";

import { useMemo, useRef, useState } from "react";
import {
  HatchDefs,
  Legend,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { wrapAngle } from "@/lib/sim";
import {
  BUILDER_SPACING,
  CELL,
  FURNITURE,
  GX0,
  GY0,
  L_FREE,
  L_OCC,
  NX,
  NY,
  ROOM,
  beamEnd,
  builderData,
  gridPaths,
  gridStats,
  inkShade,
  integrateScan,
  prob,
  trueGrid,
} from "./world";

/**
 * A robot drives through the room with known poses and builds an occupancy grid, one scan at a
 * time. Free cells fade into the paper, occupied cells fill with ink, unknown cells stay grey.
 */

const W = 560;
const PX = 66;
const M = 16;
const H = 5 * PX + 2 * M;
const X = scaleLinear([0, 8], [M, M + 8 * PX]);
const Y = scaleLinear([0, 5], [M + 5 * PX, M]);
const SPEED = 1.2; // m/s along the route
const LEVELS = 20;
const TRUTH = trueGrid();

function buildGrid(k: number, weight: number) {
  const { poses, scans } = builderData();
  const g = new Float32Array(NX * NY);
  for (let s = 0; s < k; s++) integrateScan(g, poses[s], scans[s], weight);
  return g;
}

export function OccupancyBuilder() {
  const { poses, scans } = builderData();
  const N = poses.length;
  const total = (N - 1) * BUILDER_SPACING;
  const [dist, setDist] = useState(0);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [weight, setWeight] = useState(1);
  const [showTruth, setShowTruth] = useState<"hide" | "show">("hide");
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();

  const k = started ? Math.min(N, Math.floor(dist / BUILDER_SPACING + 1e-9) + 1) : 0;
  const done = k === N;

  useAnimationFrame((rawDt) => {
    // the first frame's dt can come out slightly negative; never run time backwards
    const dt = Math.max(0, rawDt);
    setDist((d) => {
      const n = d + SPEED * dt;
      if (n >= total) {
        setPlaying(false);
        return total;
      }
      return n;
    });
  }, playing && inView);

  const grid = useMemo(() => buildGrid(k, weight), [k, weight]);
  const paths = useMemo(
    () =>
      gridPaths(
        NX,
        NY,
        (i) => Math.round((inkShade(prob(grid[i])) / 0.95) * (LEVELS - 1)),
        LEVELS,
        (i) => X(GX0 + i * CELL),
        (j) => Y(GY0 + j * CELL),
      ),
    [grid],
  );
  const stats = useMemo(() => gridStats(grid, TRUTH), [grid]);

  // where the robot is drawn: between scan poses
  const f = Math.max(0, Math.min(N - 1 - 1e-9, dist / BUILDER_SPACING));
  const a = poses[Math.floor(f)];
  const b = poses[Math.min(N - 1, Math.floor(f) + 1)];
  const t = f - Math.floor(f);
  const robot = {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    theta: a.theta + wrapAngle(b.theta - a.theta) * t,
  };
  const last = k > 0 ? { pose: poses[k - 1], beams: scans[k - 1] } : null;
  const route = poses.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" ");

  const drive = () => {
    if (done) setDist(0);
    setStarted(true);
    if (reduced) {
      setDist(total);
      return;
    }
    setPlaying(true);
  };
  const stepOne = () => {
    setPlaying(false);
    if (!started) {
      setStarted(true);
      return;
    }
    setDist((d) => Math.min(total, (Math.floor(d / BUILDER_SPACING + 1e-9) + 1) * BUILDER_SPACING));
  };
  const reset = () => {
    setPlaying(false);
    setStarted(false);
    setDist(0);
  };

  return (
    <VizFrame
      title="Building an occupancy grid"
      hint="Drive the robot round the room"
      readouts={
        <>
          <Readout label="scans" value={`${k} of ${N}`} />
          <Readout label="cells mapped" value={`${Math.round((stats.known / stats.total) * 100)}%`} color={C.ink} />
          <Readout label="wrong cells" value={stats.wrong} color={stats.wrong ? C.b : C.ink3} />
          <Readout label="hit / pass" value={`+${(L_OCC * weight).toFixed(2)} / −${Math.abs(L_FREE * weight).toFixed(2)}`} color={C.signal} />
        </>
      }
      controls={
        <>
          <Slider
            label="How much each reading counts"
            value={weight}
            min={0.25}
            max={3}
            step={0.25}
            onChange={setWeight}
            format={(v) => `×${v.toFixed(2)}`}
          />
          <Segmented
            label="The true room"
            options={[
              { value: "hide", label: "Hide" },
              { value: "show", label: "Show" },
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
              <VizButton variant="primary" onClick={drive}>
                {done ? "Drive again" : started ? "Keep driving" : "Drive"}
              </VizButton>
            )}
            <VizButton onClick={stepOne} disabled={done}>
              One scan
            </VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: mix(C.ink, 0.2), label: "unknown" },
            { color: mix(C.ink, 0.02), label: "free" },
            { color: mix(C.ink, 0.9), label: "occupied" },
            { color: C.a, label: "the latest scan" },
            ...(showTruth === "show" ? [{ color: C.b, label: "true walls and furniture" }] : []),
          ]}
        />
      }
    >
      <div ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="An occupancy grid filling in as a robot drives through a room">
          <HatchDefs id={ids.hatch} color={C.b} />
          {paths.map((d, i) => (d ? <path key={i} d={d} fill={mix(C.ink, (i / (LEVELS - 1)) * 0.95)} shapeRendering="crispEdges" /> : null))}
          {showTruth === "show" && (
            <g>
              <rect {...worldRect(ROOM, X, Y)} fill="none" stroke={C.b} strokeWidth={2} />
              {FURNITURE.map((r, i) => (
                <rect key={i} {...worldRect(r, X, Y)} fill={`url(#${ids.hatch})`} stroke={C.b} strokeWidth={1.5} />
              ))}
            </g>
          )}
          <path d={route} fill="none" stroke={C.signal} strokeOpacity={0.45} strokeWidth={1.5} strokeDasharray="4 5" />
          {last &&
            !done &&
            last.beams.map((bm, i) => {
              const e = beamEnd(last.pose, bm);
              return (
                <line key={i} x1={X(last.pose.x)} y1={Y(last.pose.y)} x2={X(e.x)} y2={Y(e.y)} stroke={C.a} strokeOpacity={0.22} strokeWidth={1} />
              );
            })}
          {last &&
            !done &&
            last.beams.map((bm, i) => {
              if (!bm.hit) return null;
              const e = beamEnd(last.pose, bm);
              return <circle key={i} cx={X(e.x)} cy={Y(e.y)} r={2.2} fill={C.a} />;
            })}
          <RobotGlyph x={X(robot.x)} y={Y(robot.y)} theta={robot.theta} r={11} />
        </svg>
      </div>
    </VizFrame>
  );
}
