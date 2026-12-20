"use client";

import { memo, useRef, useState, type ReactElement } from "react";
import {
  Arrow,
  HatchDefs,
  Label,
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
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { GoalTarget, polyline } from "./parts";
import { INSCRIBED, cellCentre } from "./nav";
import {
  NAV_BLOCK,
  NAV_GOAL,
  NAV_H,
  NAV_RES,
  NAV_STEP,
  NAV_W,
  NAV_WALLS,
  SENSOR_RANGE,
  initNav,
  navGrid,
  stepNav,
  type Layer,
  type NavState,
  type Scenario,
  type Tone,
} from "./navsim";

/**
 * The whole navigation stack at work: a robot crossing a small warehouse, and the stack drawn as
 * boxes underneath. Pick what goes wrong and watch which layer deals with it: the local planner
 * steers round a person, the global planner re-plans round a blocked aisle, and when there's no
 * route at all the behaviour tree runs recovery behaviours.
 */

const W = 560;
const PX = 38;
const WX0 = (W - NAV_W * PX) / 2;
const WY0 = 8;
const X = scaleLinear([0, NAV_W], [WX0, WX0 + NAV_W * PX]);
const Y = scaleLinear([0, NAV_H], [WY0 + NAV_H * PX, WY0]);
const D0 = WY0 + NAV_H * PX + 22;
const H = D0 + 3 * 56 + 46;
const BH = 42; // box height
const PITCH = 56; // row spacing
const SPEED = 2; // the sim runs at twice real time

const toneColor = (t: Tone) => (t === "bad" ? C.b : t === "good" ? C.good : C.signal);

const CostCells = memo(function CostCells({ cost }: { cost: Uint8Array; version: number }) {
  const s = NAV_RES * PX;
  const out: ReactElement[] = [];
  for (let r = 0; r < navGrid.rows; r++) {
    let c = 0;
    while (c < navGrid.cols) {
      const v = cost[r * navGrid.cols + c];
      const fill = v >= 254 ? null : v >= INSCRIBED ? mix(C.b, 0.13) : v > 0 ? mix(C.b, 0.02 + Math.round((0.08 * v) / 252 * 25) / 25) : null;
      let e = c + 1;
      while (e < navGrid.cols) {
        const u = cost[r * navGrid.cols + e];
        const f2 = u >= 254 ? null : u >= INSCRIBED ? mix(C.b, 0.13) : u > 0 ? mix(C.b, 0.02 + Math.round((0.08 * u) / 252 * 25) / 25) : null;
        if (f2 !== fill) break;
        e++;
      }
      if (fill) {
        const p = cellCentre(navGrid, r * navGrid.cols + c);
        out.push(<rect key={`${r}-${c}`} x={X(p.x - NAV_RES / 2)} y={Y(p.y + NAV_RES / 2)} width={(e - c) * s} height={s} fill={fill} />);
      }
      c = e;
    }
  }
  return <g shapeRendering="crispEdges">{out}</g>;
}, (a, b) => a.version === b.version);

function Box({
  x,
  y,
  w,
  h,
  title,
  tag,
  status,
  active,
  tone,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  tag?: string;
  status: string;
  active: boolean;
  tone: Tone;
}) {
  const col = toneColor(tone);
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={10}
        fill={active && tone !== "quiet" ? mix(col, 0.12) : C.surface2}
        stroke={active ? col : C.lineStrong}
        strokeWidth={active ? (tone === "quiet" ? 1.6 : 2.2) : 1.2}
      />
      <text x={x + 10} y={y + 17} fontSize={13} fontWeight={600} fill={C.ink}>
        {title}
      </text>
      {tag && (
        <text x={x + w - 10} y={y + 17} textAnchor="end" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
          {tag}
        </text>
      )}
      <text x={x + 10} y={y + h - 9} fontSize={11.5} fill={active ? (tone === "bad" ? C.b : tone === "good" ? C.good : C.ink2) : C.ink3}>
        {status}
      </text>
    </g>
  );
}

function Flow({ d, color, on }: { d: string; color: string; on: boolean }) {
  return (
    <path
      d={d}
      fill="none"
      stroke={on ? color : C.lineStrong}
      strokeWidth={on ? 2 : 1.4}
      strokeDasharray={on ? "4 8" : undefined}
      className={on ? "animate-[dash_1s_linear_infinite] motion-reduce:animate-none" : undefined}
    />
  );
}

const SCENARIOS: { value: Scenario; label: string }[] = [
  { value: "clear", label: "All clear" },
  { value: "person", label: "Someone steps in" },
  { value: "pallet", label: "Aisle blocked" },
  { value: "boxed", label: "Boxed in" },
];

export function NavStack({ initial = "person" }: { initial?: Scenario }) {
  const [scenario, setScenario] = useState<Scenario>(initial);
  const sim = useRef<NavState | null>(null);
  if (!sim.current) sim.current = initNav(scenario);
  const [, setTick] = useState(0);
  const [running, setRunning] = useState(false);
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();
  const st = sim.current;
  const over = st.mode === "arrived" || st.mode === "failed";

  useAnimationFrame((dt) => {
    const s = sim.current!;
    acc.current += dt * (reduced ? 4 : SPEED);
    let n = 0;
    while (acc.current >= NAV_STEP && n < 40) {
      acc.current -= NAV_STEP;
      stepNav(s);
      n++;
    }
    if (s.mode === "arrived" || s.mode === "failed") setRunning(false);
    setTick((k) => k + 1);
  }, running && inView);

  const restart = (sc: Scenario, run: boolean) => {
    sim.current = initNav(sc);
    acc.current = 0;
    setRunning(run);
    setTick((k) => k + 1);
  };

  const on = (l: Layer) => st.t - st.active[l].t < 1.2 && st.t >= st.active[l].t;
  const tone = (l: Layer) => st.active[l].tone;
  const moving = Math.abs(st.v) > 0.01 || Math.abs(st.w) > 0.01;
  const recovering = st.mode === "recovery";

  // Diagram geometry
  const L = { x: 8, w: 150 };
  const R = { x: 196, w: 356 };
  const row = (k: number) => D0 + k * PITCH;
  const bus = 177;

  const events = st.events.slice(-3).reverse();

  return (
    <VizFrame
      title="The navigation stack at work"
      hint="Pick what goes wrong, then run"
      readouts={
        <>
          <Readout label="time" value={`${st.t.toFixed(1)} s`} color={C.ink} />
          <Readout label="behaviour tree" value={st.btStatus} color={st.mode === "arrived" ? C.good : recovering || st.mode === "failed" ? C.b : C.ink} big />
        </>
      }
      controls={
        <>
          <div className="sm:col-span-2">
            <Segmented
              label="What happens on the way"
              options={SCENARIOS}
              value={scenario}
              onChange={(v) => {
                setScenario(v);
                restart(v, true);
              }}
            />
          </div>
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              onClick={() => {
                if (over) restart(scenario, true);
                else setRunning((r) => !r);
              }}
            >
              {over ? "Run again" : running ? "Pause" : st.t > 0 ? "Resume" : "Run"}
            </VizButton>
            <VizButton onClick={() => restart(scenario, false)}>Reset</VizButton>
          </div>
        </>
      }
      caption={
        <ul className="space-y-1 font-mono text-xs">
          {events.map((e, i) => (
            <li key={`${e.t}-${i}`} style={{ color: i === 0 ? (e.tone === "bad" ? C.b : e.tone === "good" ? C.good : C.ink2) : C.ink3 }}>
              {`${e.t.toFixed(1).padStart(5, " ")} s  ${e.text}`}
            </li>
          ))}
        </ul>
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot crossing a warehouse, with the navigation stack drawn as boxes that light up when they act">
          <HatchDefs id={ids.hatch} />
          {/* ── the world ── */}
          <rect x={X(0)} y={Y(NAV_H)} width={NAV_W * PX} height={NAV_H * PX} fill={C.surface} />
          <CostCells cost={st.cost} version={st.costVersion} />
          {NAV_WALLS.map((r, i) => (
            <Obstacle key={i} {...worldRect(r, X, Y)} hatchId={ids.hatch} stroke={C.ink3} />
          ))}
          <Obstacle {...worldRect(NAV_BLOCK, X, Y)} hatchId={ids.hatch} />
          <Label x={X((NAV_BLOCK.x0 + NAV_BLOCK.x1) / 2)} y={Y((NAV_BLOCK.y0 + NAV_BLOCK.y1) / 2) + 4} color={C.ink3} size={12}>
            shelving
          </Label>
          {st.dyn
            .filter((o) => !o.hidden && (o.goneAt === null || st.t < o.goneAt + 0.6))
            .map((o) => {
              const fade = o.goneAt !== null && st.t > o.goneAt ? Math.max(0, 1 - (st.t - o.goneAt) / 0.6) : 1;
              return (
                <g key={o.id} opacity={fade}>
                  {o.circle ? (
                    <>
                      <circle cx={X(o.circle.x)} cy={Y(o.circle.y)} r={o.circle.r * PX} fill={C.surface2} />
                      <circle cx={X(o.circle.x)} cy={Y(o.circle.y)} r={o.circle.r * PX} fill={`url(#${ids.hatch})`} stroke={C.ink2} strokeWidth={1.5} />
                    </>
                  ) : (
                    <Obstacle {...worldRect(o.rect!, X, Y)} hatchId={ids.hatch} />
                  )}
                  <Label
                    x={o.circle ? X(o.circle.x) : X((o.rect!.x0 + o.rect!.x1) / 2)}
                    y={o.circle ? Y(o.circle.y) - o.circle.r * PX - 5 : Y(o.rect!.y1) - 4}
                    color={C.ink2}
                    size={11}
                  >
                    {o.label}
                  </Label>
                </g>
              );
            })}
          {st.path && <path d={polyline(st.path.map((p) => ({ x: X(p.x), y: Y(p.y) })))} fill="none" stroke={mix(C.signal, 0.7)} strokeWidth={2} strokeDasharray="6 4" strokeLinejoin="round" />}
          {st.arc.length > 1 && <path d={polyline(st.arc.map((p) => ({ x: X(p.x), y: Y(p.y) })))} fill="none" stroke={C.signal} strokeWidth={3.2} strokeLinecap="round" />}
          <circle cx={X(st.pose.x)} cy={Y(st.pose.y)} r={SENSOR_RANGE * PX} fill="none" stroke={C.a} strokeWidth={1} strokeDasharray="2 5" opacity={0.7} />
          <GoalTarget x={X(NAV_GOAL.x)} y={Y(NAV_GOAL.y)} r={8} />
          <RobotGlyph x={X(st.pose.x)} y={Y(st.pose.y)} theta={st.pose.theta} r={7.5} />

          {/* ── the stack ── */}
          {/* inputs → bus → planners */}
          <Flow d={`M${L.x + L.w} ${row(0) + 21} H${bus}`} color={C.a} on />
          <Flow d={`M${L.x + L.w} ${row(1) + 21} H${bus}`} color={C.ink2} on />
          <Flow d={`M${L.x + L.w} ${row(2) + 21} H${bus}`} color={C.a} on />
          <Flow d={`M${bus} ${row(0) + 21} V${row(2) + 21}`} color={C.a} on />
          <Flow d={`M${bus} ${row(1) + 21} H${R.x}`} color={C.a} on />
          <Flow d={`M${bus} ${row(2) + 21} H${R.x}`} color={C.a} on />
          <Arrow from={{ x: R.x - 9, y: row(1) + 21 }} to={{ x: R.x - 1, y: row(1) + 21 }} color={C.a} head={7} />
          <Arrow from={{ x: R.x - 9, y: row(2) + 21 }} to={{ x: R.x - 1, y: row(2) + 21 }} color={C.a} head={7} />
          {/* BT → global → local → motors */}
          <Flow d={`M${R.x + 60} ${row(0) + BH} V${row(1)}`} color={C.violet} on={on("bt") || on("global")} />
          <Flow d={`M${R.x + 60} ${row(1) + BH} V${row(2)}`} color={C.signal} on={!!st.path && st.mode === "follow"} />
          <Flow d={`M${R.x + 60} ${row(2) + BH} V${row(3)}`} color={C.signal} on={moving} />
          <Flow d={`M${R.x + 166} ${row(0) + 21} H${R.x + 182}`} color={C.b} on={recovering} />
          <text x={R.x + 68} y={row(1) + BH + 11} fontSize={11} fill={C.ink3}>
            the path
          </text>
          <text x={R.x + 68} y={row(2) + BH + 11} fontSize={11} fill={C.ink3}>
            v and ω
          </text>
          <text x={R.x + 68} y={row(0) + BH + 11} fontSize={11} fill={C.ink3}>
            the goal
          </text>

          <Box x={L.x} y={row(0)} w={L.w} h={BH} title="Sensors" status="lidar, wheel odometry" active={on("sensors")} tone={tone("sensors")} />
          <Box x={L.x} y={row(1)} w={L.w} h={BH} title="Map" status="built earlier by SLAM" active={false} tone="info" />
          <Box x={L.x} y={row(2)} w={L.w} h={BH} title="Localization" status="particle filter: pose" active={false} tone="info" />
          <text x={L.x + 2} y={row(3) + 20} fontSize={11} fill={C.ink3}>
            feed the costmaps and
          </text>
          <text x={L.x + 2} y={row(3) + 34} fontSize={11} fill={C.ink3}>
            the robot&apos;s pose to both planners
          </text>

          <Box x={R.x} y={row(0)} w={166} h={BH} title="Behaviour tree" status={st.mode === "recovery" ? "recovering" : st.mode === "arrived" ? "done" : st.mode === "failed" ? "gave up" : "navigate to goal"} active={on("bt")} tone={tone("bt")} />
          <Box x={R.x + 182} y={row(0)} w={R.w - 182} h={BH} title="Recovery" status={st.recoveryStatus} active={recovering || on("recovery")} tone={recovering ? "bad" : tone("recovery")} />
          <Box x={R.x} y={row(1)} w={R.w} h={BH} title="Global planner" tag="A* on the costmap · 1 Hz" status={st.globalStatus} active={on("global")} tone={tone("global")} />
          <Box x={R.x} y={row(2)} w={R.w} h={BH} title="Local planner" tag="DWA · 10 Hz" status={st.mode === "follow" ? st.localStatus : "paused"} active={on("local")} tone={tone("local")} />
          <Box x={R.x} y={row(3)} w={R.w} h={BH} title="Motors" tag="wheel speeds" status={moving ? `v ${st.v.toFixed(2)} m/s · ω ${st.w.toFixed(2)} rad/s` : "stopped"} active={false} tone="info" />
        </svg>
      </div>
    </VizFrame>
  );
}
