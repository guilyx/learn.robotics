"use client";

import { useRef, useState } from "react";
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
  useReadableFontSize,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { START, baseGrid, makeLearner, qIndex, rollout, type RC } from "./gridworld";
import { CELL, CellBase, Charger, GRID_H, GridLines, PolicyArrow, cellX, cellY, centre } from "./GridParts";

/**
 * Tabular Q-learning, live. Each cell is split into four triangles, one per action, shaded by
 * that action's Q-value (orange = good, crimson = bad, plain = not tried yet). Arrows show the
 * greedy action where the robot has learned a preference. The sparkline below plots the return
 * of every episode.
 */

const W = 560;
const SP = { t: GRID_H + 40, h: 92 };
const H = SP.t + SP.h + 30;
const REWARDS = { goal: 10, pit: -10, step: -1 };
const GAMMA = 0.9;
const HEADINGS = [Math.PI / 2, 0, -Math.PI / 2, Math.PI];
const RATES = { watch: 6, fast: 120 } as const;
const GX0 = cellX(0);
const GX1 = cellX(7);

function triangle(s: RC, a: number) {
  const x0 = cellX(s.c);
  const y0 = cellY(s.r);
  const cx = x0 + CELL / 2;
  const cy = y0 + CELL / 2;
  const tl = `${x0},${y0}`;
  const tr = `${x0 + CELL},${y0}`;
  const br = `${x0 + CELL},${y0 + CELL}`;
  const bl = `${x0},${y0 + CELL}`;
  const c = `${cx},${cy}`;
  return [`${tl} ${tr} ${c}`, `${tr} ${br} ${c}`, `${br} ${bl} ${c}`, `${bl} ${tl} ${c}`][a];
}

export function QLearningLive({ full = false }: { full?: boolean }) {
  const grid = baseGrid();
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11, 16);
  const learner = useRef(makeLearner(7));
  const [, setVersion] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<keyof typeof RATES>("watch");
  const [eps, setEps] = useState(0.1);
  const [alpha, setAlpha] = useState(0.5);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const acc = useRef(0);
  const L = learner.current;
  const st = L.st;

  useAnimationFrame((dt) => {
    acc.current += dt * RATES[speed];
    let n = Math.floor(acc.current);
    acc.current -= n;
    n = Math.min(n, 400);
    for (let i = 0; i < n; i++) L.step(grid, REWARDS, GAMMA, alpha, eps);
    if (n) setVersion((v) => v + 1);
  }, playing && inView);

  const reset = () => {
    learner.current = makeLearner(7);
    acc.current = 0;
    setPlaying(false);
    setVersion((v) => v + 1);
  };
  const jump = (episodes: number) => {
    L.runEpisodes(episodes, grid, REWARDS, GAMMA, alpha, eps);
    setVersion((v) => v + 1);
  };

  // greedy route from the start, using Q (first best on ties)
  const greedy = (s: RC) => {
    let best = -Infinity;
    let arg = 0;
    for (let a = 0; a < 4; a++) {
      const q = st.Q[qIndex(s, a)];
      if (q > best + 1e-9) {
        best = q;
        arg = a;
      }
    }
    return arg;
  };
  const tried = (s: RC) => [0, 1, 2, 3].some((a) => st.Q[qIndex(s, a)] !== 0);
  const route = rollout(grid, greedy, REWARDS, START, 40);
  const onRoute = new Set(route.path.slice(0, -1).map((q) => `${q.r},${q.c}`));
  const routeText =
    route.kind === "goal"
      ? { text: `reaches the charger in ${route.path.length - 1} moves`, color: C.good }
      : route.kind === "pit"
        ? { text: "ends in a pit", color: C.b }
        : { text: "doesn't reach the charger yet", color: C.ink3 };

  const qFill = (v: number) =>
    v === 0 ? C.surface : v > 0 ? mix(C.signal, 0.1 + 0.55 * Math.min(1, v / 10)) : mix(C.b, 0.08 + 0.5 * Math.min(1, -v / 10));

  // sparkline of returns
  const rets = st.returns;
  const nShow = Math.max(60, rets.length);
  const SX = scaleLinear([0, nShow], [GX0, GX1]);
  const SY = scaleLinear([-60, 5], [SP.t + SP.h, SP.t]);
  const spark = rets.map((v, i) => `${i ? "L" : "M"}${SX(i + 0.5).toFixed(1)} ${SY(Math.max(-60, v)).toFixed(1)}`).join(" ");
  const last = st.last;
  const heading = last ? HEADINGS[last.a] : Math.PI / 2;
  const pos = centre(st.s);

  return (
    <VizFrame
      title="Q-learning on the warehouse floor"
      hint={playing ? "Learning…" : "Press Play"}
      readouts={
        <>
          <Readout label="episode" value={st.episode + 1} />
          <Readout label="greedy route from the start" value={routeText.text} color={routeText.color} />
          {full && st.ends.length > 0 && (
            <Readout
              label={`charged, last ${Math.min(50, st.ends.length)} episodes`}
              value={`${st.ends.slice(-50).filter((e) => e === "goal").length} of ${Math.min(50, st.ends.length)}`}
              color={C.a}
            />
          )}
        </>
      }
      controls={
        <>
          <div className="flex flex-wrap items-end gap-2">
            <VizButton variant="primary" onClick={() => setPlaying((p) => !p)}>
              {playing ? "Pause" : "Play"}
            </VizButton>
            <VizButton onClick={() => jump(100)}>+100 episodes</VizButton>
            <VizButton onClick={reset}>Reset</VizButton>
          </div>
          <Segmented
            label="Speed"
            options={[
              { value: "watch", label: "Watch" },
              { value: "fast", label: "Fast" },
            ]}
            value={speed}
            onChange={setSpeed}
          />
          {full && (
            <>
              <Slider label="Exploration ε (chance of a random move)" value={eps} min={0} max={0.6} step={0.05} onChange={setEps} format={(v) => v.toFixed(2)} />
              <Slider label="Learning rate α" value={alpha} min={0.05} max={1} step={0.05} onChange={setAlpha} format={(v) => v.toFixed(2)} />
            </>
          )}
        </>
      }
      caption={
        <Legend
          items={[
            { color: mix(C.signal, 0.6), label: "Q above 0" },
            { color: mix(C.b, 0.55), label: "Q below 0" },
            { color: C.signal, label: "greedy move (bold: route from the start)", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A gridworld whose cells fill in with learned Q-values as the robot practises">
          <HatchDefs id={ids.hatch} />
          {grid.map((row, r) =>
            row.map((cell, c) =>
              cell === "floor" ? (
                <g key={`${r}-${c}`}>
                  {[0, 1, 2, 3].map((a) => (
                    <polygon key={a} points={triangle({ r, c }, a)} fill={qFill(st.Q[qIndex({ r, c }, a)])} stroke={C.line} strokeWidth={0.6} />
                  ))}
                </g>
              ) : (
                <CellBase key={`${r}-${c}`} cell={cell} r={r} c={c} hatchId={ids.hatch} />
              ),
            ),
          )}
          <GridLines />
          {grid.map((row, r) =>
            row.map((cell, c) => {
              if (cell === "goal") return <Charger key={`g${r}${c}`} x={cellX(c) + CELL / 2} y={cellY(r) + CELL / 2} />;
              if (cell !== "floor" || !tried({ r, c })) return null;
              const bold = onRoute.has(`${r},${c}`) && route.kind === "goal";
              return bold ? (
                <PolicyArrow key={`a${r}${c}`} s={{ r, c }} a={greedy({ r, c })} len={22} width={3} />
              ) : (
                <PolicyArrow key={`a${r}${c}`} s={{ r, c }} a={greedy({ r, c })} len={16} width={1.8} color={mix(C.ink, 0.45)} />
              );
            }),
          )}
          {/* the Q-value just updated */}
          {last && speed === "watch" && (
            <polygon points={triangle(last.s, last.a)} fill="none" stroke={C.grad} strokeWidth={3} strokeLinejoin="round" />
          )}
          <RobotGlyph x={pos.x} y={pos.y} theta={heading} r={13} />

          {/* returns per episode */}
          <g ref={fsRef}>
            <line x1={GX0} x2={GX1} y1={SY(1)} y2={SY(1)} stroke={C.a} strokeDasharray="4 4" />
            <line x1={GX0} x2={GX1} y1={SY(0)} y2={SY(0)} stroke={C.line} />
            <line x1={GX0} x2={GX0} y1={SP.t} y2={SP.t + SP.h} stroke={C.lineStrong} />
            <line x1={GX0} x2={GX1} y1={SP.t + SP.h} y2={SP.t + SP.h} stroke={C.lineStrong} />
            <text x={GX0} y={SP.t - 10} fontSize={fs} fill={C.ink2}>
              Return of each episode
            </text>
            <text x={GX1} y={SY(1) - 5} textAnchor="end" fontSize={fs * 0.9} fill={C.a}>
              best possible: +1
            </text>
            <text x={GX0 - 6} y={SY(0) + fs * 0.35} textAnchor="end" fontSize={fs * 0.85} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              0
            </text>
            <text x={GX0 - 6} y={SY(-60) + fs * 0.35} textAnchor="end" fontSize={fs * 0.85} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              −60
            </text>
            <text x={GX1} y={SP.t + SP.h + fs + 6} textAnchor="end" fontSize={fs * 0.85} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              {`episode ${nShow}`}
            </text>
            {rets.length > 0 && <path d={spark} fill="none" stroke={C.signal} strokeWidth={1.6} strokeLinejoin="round" />}
            {rets.length === 0 && (
              <text x={(GX0 + GX1) / 2} y={SP.t + SP.h / 2} textAnchor="middle" fontSize={fs} fill={C.ink3}>
                no episodes finished yet
              </text>
            )}
          </g>
        </svg>
      </div>
    </VizFrame>
  );
}
