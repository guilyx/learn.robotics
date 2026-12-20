"use client";

import { useMemo, useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Obstacle,
  Legend,
  Readout,
  RobotGlyph,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useInView,
  useReadableFontSize,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { GOAL, GOAL_R, OBSTACLES, ROOM, START, growRRT, pathLength, shortcut, treePath } from "./rrt";
import { useReplay } from "./GridParts";

/**
 * A rapidly-exploring random tree growing through a room. Each iteration picks a random point
 * (blue cross), finds the nearest node of the tree, and takes one step towards the point if the
 * step doesn't hit anything. Seeded, so the same tree grows every time.
 */

const W = 560;
const PAD = 14;
const PX = (W - 2 * PAD) / ROOM.w; // pixels per metre, same on both axes
const H = ROOM.h * PX + 2 * PAD;
const X = scaleLinear([0, ROOM.w], [PAD, PAD + ROOM.w * PX]);
const Y = scaleLinear([0, ROOM.h], [H - PAD, PAD]);
const SEEDS = [6, 2, 7, 4, 5];

export function RRTGrow({ step: step0 = 0.5 }: { step?: number }) {
  const [step, setStep] = useState(Number(step0));
  const [seedIdx, setSeedIdx] = useState(0);
  const [smooth, setSmooth] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const ids = useSvgIds();
  const [labelRef, lfs] = useReadableFontSize<SVGGElement>(12, 19);

  const run = useMemo(() => growRRT(step, SEEDS[seedIdx % SEEDS.length]), [step, seedIdx]);
  const total = run.foundAt > 0 ? run.foundAt : run.steps.length;
  const replay = useReplay(total, 70, inView);
  const { k, done } = replay;

  const found = run.foundAt > 0 && k >= run.foundAt;
  // nodes are appended in order, so the tree after k iterations is a prefix of run.nodes
  let count = 1;
  for (let i = 0; i < Math.min(k, run.steps.length); i++) if (run.steps[i].added >= 0) count = run.steps[i].added + 1;
  if (found) count = run.nodes.length;
  const nodes = run.nodes.slice(0, count);
  const last = k > 0 && k <= run.steps.length ? run.steps[k - 1] : null;
  const raw = found ? treePath(run.nodes, run.goalNode) : null;
  const smoothed = raw ? shortcut(raw) : null;

  const restart = (fn: () => void) => {
    fn();
    replay.reset();
    setSmooth(false);
  };

  const pt = (p: { x: number; y: number }) => `${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`;

  return (
    <VizFrame
      title="A random tree"
      hint="Grow it one step at a time, or run it"
      readouts={
        <>
          <Readout label="iterations" value={Math.min(k, total)} />
          <Readout label="tree nodes" value={nodes.length} color={C.signal} />
          <Readout
            label="path"
            value={found && raw ? `${pathLength(smooth && smoothed ? smoothed : raw).toFixed(1)} m${smooth ? " (smoothed)" : ""}` : "not yet"}
            color={found ? C.signal : C.ink3}
            big
          />
        </>
      }
      controls={
        <>
          <div className="flex flex-wrap items-end gap-2">
            {replay.running ? (
              <VizButton variant="primary" onClick={replay.pause}>
                Pause
              </VizButton>
            ) : (
              <VizButton variant="primary" onClick={replay.run} disabled={done}>
                {k > 0 && !done ? "Resume" : "Run"}
              </VizButton>
            )}
            <VizButton onClick={replay.step} disabled={done}>
              Grow once
            </VizButton>
            <VizButton onClick={() => restart(() => {})}>Reset</VizButton>
            <VizButton onClick={() => restart(() => setSeedIdx((s) => s + 1))}>New random tree</VizButton>
          </div>
          <div className="flex flex-col gap-3">
            <Slider
              label="Step size"
              value={step}
              min={0.2}
              max={1.5}
              step={0.1}
              onChange={(v) => restart(() => setStep(Number(v.toFixed(1))))}
              format={(v) => `${v.toFixed(1)} m`}
            />
            {found && (
              <Segmented
                label="Smooth the path"
                options={[
                  { value: 0, label: "Off" },
                  { value: 1, label: "Shortcut" },
                ]}
                value={smooth ? 1 : 0}
                onChange={(v) => setSmooth(v === 1)}
              />
            )}
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "the tree", shape: "line" },
            { color: C.a, label: "random sample" },
            { color: C.b, label: "step blocked" },
          ]}
        />
      }
    >
      <div ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A random tree growing from a robot through a room with walls">
          <HatchDefs id={ids.hatch} />
          <rect x={X(0)} y={Y(ROOM.h)} width={ROOM.w * PX} height={ROOM.h * PX} fill={C.surface} stroke={C.lineStrong} strokeWidth={1.5} />
          {Array.from({ length: ROOM.w - 1 }, (_, i) => (
            <line key={`gx${i}`} x1={X(i + 1)} x2={X(i + 1)} y1={Y(0)} y2={Y(ROOM.h)} stroke={C.line} />
          ))}
          {Array.from({ length: ROOM.h - 1 }, (_, i) => (
            <line key={`gy${i}`} y1={Y(i + 1)} y2={Y(i + 1)} x1={X(0)} x2={X(ROOM.w)} stroke={C.line} />
          ))}
          {OBSTACLES.map((r, i) => (
            <Obstacle key={i} {...worldRect(r, X, Y)} hatchId={ids.hatch} />
          ))}

          {/* goal region */}
          <circle cx={X(GOAL.x)} cy={Y(GOAL.y)} r={GOAL_R * PX} fill="none" stroke={C.a} strokeWidth={2} strokeDasharray="4 3" />
          <circle cx={X(GOAL.x)} cy={Y(GOAL.y)} r={4.5} fill={C.a} />
          <g ref={labelRef}>
            <Label x={X(GOAL.x)} y={Y(GOAL.y) - GOAL_R * PX - 6} color={C.a} weight={600} size={lfs}>
              goal
            </Label>
          </g>

          {/* the tree */}
          <g stroke={C.signal} strokeWidth={1.3} opacity={raw ? 0.55 : 1}>
            {nodes.map((n, i) =>
              n.parent >= 0 ? <line key={i} x1={X(n.p.x)} y1={Y(n.p.y)} x2={X(nodes[n.parent].p.x)} y2={Y(nodes[n.parent].p.y)} /> : null,
            )}
          </g>
          {nodes.length < 400 &&
            nodes.map((n, i) => <circle key={`n${i}`} cx={X(n.p.x)} cy={Y(n.p.y)} r={1.9} fill={C.signal} opacity={raw ? 0.55 : 1} />)}

          {/* the latest iteration */}
          {last && !found && (
            <g>
              <line
                x1={X(run.nodes[last.nearest].p.x)}
                y1={Y(run.nodes[last.nearest].p.y)}
                x2={X(last.sample.x)}
                y2={Y(last.sample.y)}
                stroke={C.ink3}
                strokeWidth={1.2}
                strokeDasharray="3 3"
              />
              {last.added >= 0 ? (
                <circle cx={X(last.next.x)} cy={Y(last.next.y)} r={4.5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />
              ) : (
                <g stroke={C.b} strokeWidth={2.4} strokeLinecap="round">
                  <line x1={X(run.nodes[last.nearest].p.x)} y1={Y(run.nodes[last.nearest].p.y)} x2={X(last.next.x)} y2={Y(last.next.y)} />
                  <line x1={X(last.next.x) - 4} y1={Y(last.next.y) - 4} x2={X(last.next.x) + 4} y2={Y(last.next.y) + 4} />
                  <line x1={X(last.next.x) - 4} y1={Y(last.next.y) + 4} x2={X(last.next.x) + 4} y2={Y(last.next.y) - 4} />
                </g>
              )}
              <g stroke={C.a} strokeWidth={2.2} strokeLinecap="round">
                <line x1={X(last.sample.x) - 5} y1={Y(last.sample.y) - 5} x2={X(last.sample.x) + 5} y2={Y(last.sample.y) + 5} />
                <line x1={X(last.sample.x) - 5} y1={Y(last.sample.y) + 5} x2={X(last.sample.x) + 5} y2={Y(last.sample.y) - 5} />
              </g>
            </g>
          )}

          {/* the path */}
          {raw && (
            <path
              d={`M${raw.map(pt).join(" L")}`}
              fill="none"
              stroke={smooth ? C.ink3 : C.signal}
              strokeWidth={smooth ? 2 : 3.2}
              strokeDasharray={smooth ? "5 4" : undefined}
              strokeLinejoin="round"
            />
          )}
          {smooth && smoothed && (
            <g>
              <path d={`M${smoothed.map(pt).join(" L")}`} fill="none" stroke={C.signal} strokeWidth={3.4} strokeLinejoin="round" />
              {smoothed.map((p, i) => (
                <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={4.5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />
              ))}
            </g>
          )}

          <RobotGlyph x={X(START.x)} y={Y(START.y)} theta={Math.PI / 4} r={12} />
        </svg>
      </div>
    </VizFrame>
  );
}
