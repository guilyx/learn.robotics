"use client";

import { useMemo, useRef, useState } from "react";
import {
  Axes,
  Label,
  Legend,
  Readout,
  RobotGlyph,
  Segmented,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useReadableFontSize,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { noiseSource } from "@/lib/data";
import { wrapAngle } from "@/lib/sim";
import {
  DT,
  HALF_WIDTH,
  LINE,
  SD,
  SHOVE,
  SPSI,
  START_POSE,
  advance,
  makeClone,
  observe,
  recordDemos,
  type Pose,
} from "./track";

/**
 * Behaviour cloning on a track. The clone copies whatever the expert did in the most similar
 * recorded moments. Trained only on clean laps, it has never seen the robot off the line, so a
 * bumpy floor or a shove sends it somewhere the data doesn't cover, and it drifts off. Add
 * recovery demonstrations and it knows the way back.
 *
 * Top: the track (same scale on x and y). Bottom: every recorded moment as a dot in
 * (offset, heading error) space, with the clone's current moment in orange.
 */

const W = 560;
const PXM = 71; // pixels per metre on the track
const TX = scaleLinear([-3.75, 3.75], [W / 2 - 3.75 * PXM, W / 2 + 3.75 * PXM]);
const TY = scaleLinear([-1.95, 1.95], [12 + 3.9 * PXM, 12]);
const PANEL_T = 12 + 3.9 * PXM + 46;
const PANEL_H = 140;
const SX = scaleLinear([-40, 40], [74, W - 20]);
const SY = scaleLinear([-40, 40], [PANEL_T + PANEL_H, PANEL_T]);
const H = PANEL_T + PANEL_H + 52;
const SPEED = 2; // simulated seconds per real second
const WOBBLE = 0.8; // rad/s of random steering error per step on the bumpy floor

const LAPS = recordDemos("laps");
const RECOVERY = recordDemos("recovery");
const LAP_SAMPLES = LAPS.flatMap((d) => d.samples);
const ALL_SAMPLES = [...LAP_SAMPLES, ...RECOVERY.flatMap((d) => d.samples)];
const ALL_DEMOS = [...LAPS, ...RECOVERY];
const CLONES = { laps: makeClone(LAP_SAMPLES), all: makeClone(ALL_SAMPLES) };

const toPath = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${TX(p.x).toFixed(1)} ${TY(p.y).toFixed(1)}`).join(" ");
const edge = (side: number) =>
  toPath(
    [...LINE, LINE[0]].map((q) => ({ x: q.x - Math.sin(q.heading) * HALF_WIDTH * side, y: q.y + Math.cos(q.heading) * HALF_WIDTH * side })),
  ) + " Z";
const CENTRE = toPath([...LINE, LINE[0]]);
const INNER = edge(1);
const OUTER = edge(-1);

type Sim = { p: Pose; hint: number; t: number; trail: { x: number; y: number; d: number; psi: number }[]; offAt: number | null; noise: ReturnType<typeof noiseSource>; shoveAt: number | null };

const newSim = (): Sim => ({ p: START_POSE, hint: -1, t: 0, trail: [], offAt: null, noise: noiseSource(11), shoveAt: null });

export function CloneDriver({ initialData = "laps", initialFloor = "smooth" }: { initialData?: "laps" | "all"; initialFloor?: "smooth" | "bumpy" }) {
  const [data, setData] = useState<"laps" | "all">(initialData === "all" ? "all" : "laps");
  const [floor, setFloor] = useState<"smooth" | "bumpy">(initialFloor === "bumpy" ? "bumpy" : "smooth");
  const [playing, setPlaying] = useState(false);
  const [, setVersion] = useState(0);
  const sim = useRef<Sim>(newSim());
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11, 16);

  const restart = () => {
    sim.current = newSim();
    acc.current = 0;
    setVersion((v) => v + 1);
  };

  useAnimationFrame((dt) => {
    const s = sim.current;
    if (s.offAt !== null) {
      setPlaying(false);
      return;
    }
    acc.current += dt * SPEED;
    const policy = CLONES[data];
    let steps = 0;
    while (acc.current >= DT && steps < 20) {
      acc.current -= DT;
      steps++;
      const o = observe(s.p, s.hint);
      s.hint = o.i;
      s.trail.push({ x: s.p.x, y: s.p.y, d: o.d, psi: o.psi });
      if (s.trail.length > 900) s.trail.shift();
      if (Math.abs(o.d) > HALF_WIDTH) {
        s.offAt = s.t;
        break;
      }
      s.p = advance(s.p, policy(o) + (floor === "bumpy" ? s.noise.normal(WOBBLE) : 0));
      s.t += DT;
    }
    setVersion((v) => v + 1);
  }, playing && inView);

  const s = sim.current;
  const o = observe(s.p, s.hint);
  const samples = data === "laps" ? LAP_SAMPLES : ALL_SAMPLES;
  const demos = data === "laps" ? LAPS : ALL_DEMOS;

  // how far is the current moment from anything the expert showed? (in the clone's own units)
  const nearest = useMemo(() => {
    let best = Infinity;
    for (const q of samples) best = Math.min(best, ((o.d - q.d) / SD) ** 2 + ((o.psi - q.psi) / SPSI) ** 2);
    return Math.sqrt(best);
  }, [samples, o.d, o.psi]);
  const unseen = nearest > 1.5;

  const dots = useMemo(
    () =>
      samples
        .filter((_, i) => i % 2 === 0)
        .map((q, i) => (
          <circle key={i} cx={SX(clampCm(q.d * 100))} cy={SY(clampDeg((q.psi * 180) / Math.PI))} r={1.7} fill={mix(C.a, 0.55)} />
        )),
    [samples],
  );
  const demoPaths = useMemo(
    () => demos.map((d, i) => <path key={i} d={toPath(d.path)} fill="none" stroke={C.a} strokeWidth={1.3} opacity={0.55} />),
    [demos],
  );

  const trail = s.trail.slice(-400);
  const stateTrail = s.trail.slice(-50);
  const cur = { d: clampCm(o.d * 100), psi: clampDeg((wrapAngle(o.psi) * 180) / Math.PI) };

  const status =
    s.offAt !== null
      ? { text: `off the track at ${s.offAt.toFixed(1)} s`, color: C.b }
      : s.t === 0
        ? { text: "ready", color: C.ink3 }
        : { text: "on the track", color: C.good };

  return (
    <VizFrame
      title="A robot that copies an expert"
      hint="Drive, then try the bumpy floor or a shove"
      readouts={
        <>
          <Readout label="time" value={`${s.t.toFixed(1)} s`} />
          <Readout label="off the line by" value={`${Math.abs(o.d * 100).toFixed(0)} cm`} color={Math.abs(o.d) > 0.2 ? C.b : C.ink} />
          <Readout label="status" value={status.text} color={status.color} big />
        </>
      }
      controls={
        <>
          <Segmented
            label="Trained on"
            options={[
              { value: "laps", label: "Expert laps" },
              { value: "all", label: "Laps + recoveries" },
            ]}
            value={data}
            onChange={(v) => {
              setData(v);
              restart();
            }}
          />
          <Segmented
            label="Floor"
            options={[
              { value: "smooth", label: "Smooth" },
              { value: "bumpy", label: "Bumpy" },
            ]}
            value={floor}
            onChange={(v) => {
              setFloor(v);
              restart();
            }}
          />
          <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
            <VizButton
              variant="primary"
              onClick={() => {
                if (s.offAt !== null) restart();
                setPlaying((p) => !p || s.offAt !== null);
              }}
            >
              {playing ? "Pause" : s.offAt !== null ? "Drive again" : "Drive"}
            </VizButton>
            <VizButton
              disabled={s.offAt !== null}
              onClick={() => {
                sim.current.p = { ...s.p, theta: wrapAngle(s.p.theta + SHOVE) };
                sim.current.shoveAt = s.t;
                setVersion((v) => v + 1);
              }}
            >
              Shove it 30°
            </VizButton>
            <VizButton
              onClick={() => {
                setPlaying(false);
                restart();
              }}
            >
              Restart
            </VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.a, label: "expert's demonstrations", shape: "line" },
            { color: C.signal, label: "the clone's path", shape: "line" },
            { color: mix(C.a, 0.55), label: "a recorded moment" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot cloned from demonstrations driving round an oval track, and a plot of the situations the expert demonstrated">
          {/* the track */}
          <path d={`${OUTER} ${INNER}`} fill={C.surface2} fillRule="evenodd" />
          <path d={OUTER} fill="none" stroke={C.lineStrong} strokeWidth={1.4} />
          <path d={INNER} fill="none" stroke={C.lineStrong} strokeWidth={1.4} />
          <path d={CENTRE} fill="none" stroke={C.ink3} strokeWidth={1} strokeDasharray="6 6" />
          {demoPaths}
          {trail.length > 1 && <path d={toPath(trail)} fill="none" stroke={C.signal} strokeWidth={2.4} strokeLinejoin="round" />}
          {s.offAt !== null && (
            <circle cx={TX(s.p.x)} cy={TY(s.p.y)} r={24} fill="none" stroke={C.b} strokeWidth={2} strokeDasharray="4 4" />
          )}
          <RobotGlyph x={TX(s.p.x)} y={TY(s.p.y)} theta={s.p.theta} r={11} />

          <g ref={fsRef}>
            <text x={W / 2} y={TY(0) - 6} textAnchor="middle" fontSize={fs} fill={C.ink3}>
              {data === "laps" ? "trained on 2 clean laps" : "trained on 2 laps + 22 recoveries"}
            </text>
            <text x={W / 2} y={TY(0) + fs + 4} textAnchor="middle" fontSize={fs} fill={C.ink3}>
              {floor === "bumpy" ? "bumpy floor: small random steering errors" : "smooth floor"}
            </text>

            {/* what the expert showed, as moments in (offset, heading error) */}
            <Axes
              x={SX}
              y={SY}
              xTicks={[-40, -20, 0, 20, 40]}
              yTicks={[-40, 0, 40]}
              xLabel="Offset from the line (cm)"
              yLabel="Heading error (°)"
            />
            {dots}
            {stateTrail.length > 1 && (
              <path
                d={stateTrail.map((q, i) => `${i ? "L" : "M"}${SX(clampCm(q.d * 100)).toFixed(1)} ${SY(clampDeg((q.psi * 180) / Math.PI)).toFixed(1)}`).join(" ")}
                fill="none"
                stroke={C.signal}
                strokeWidth={1.6}
                opacity={0.7}
              />
            )}
            <circle cx={SX(cur.d)} cy={SY(cur.psi)} r={5.5} fill={C.signal} stroke={C.surface} strokeWidth={1.5} />
            {unseen && (
              <Label x={SX(cur.d) + (cur.d > 15 ? -10 : 10)} y={SY(cur.psi) - 10} anchor={cur.d > 15 ? "end" : "start"} color={C.b} size={fs} weight={600}>
                the expert never showed this
              </Label>
            )}
          </g>
        </svg>
      </div>
    </VizFrame>
  );
}

function clampCm(v: number) {
  return Math.max(-40, Math.min(40, v));
}
function clampDeg(v: number) {
  return Math.max(-40, Math.min(40, v));
}
