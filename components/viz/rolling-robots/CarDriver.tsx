"use client";

import { useRef, useState } from "react";
import {
  HatchDefs,
  Label,
  Legend,
  Obstacle,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useAnimationFrame,
  useInView,
  useSvgIds,
  worldRect,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { wrapAngle } from "@/lib/sim";
import {
  CAR,
  STREET,
  ackermann,
  bicycleStep,
  boxPoly,
  carCorners,
  deg,
  pathD,
  polygonsOverlap,
  rad,
  turnRadius,
  type Pose,
  type XY,
} from "./rolling";
import { CarTop, FloorGrid, TurnCentre } from "./parts";

/**
 * Drive a car-like robot with the kinematic bicycle model: pick a steering angle and a speed,
 * press Drive. The orange arc is where the next few metres take it; the crosshair is the
 * turning centre. "Park it" adds two parked cars and a space to reverse into.
 */

const W = 560;
const K = 28; // px per metre, same on both axes
const FW = W / K; // 20 m
const Y0 = -0.8;
const Y1 = 8.2;
const H = Math.round((Y1 - Y0) * K);
const X = scaleLinear([0, FW], [0, W]);
const Y = scaleLinear([Y0, Y1], [H, 0]);
const DT = 1 / 120;
const DRIVE_START: Pose = { x: 10, y: 0.5, theta: 0 };

type Mode = "drive" | "park";
type Status = "ok" | "bump" | "parked";

function collides(p: Pose) {
  const c = carCorners(p);
  if (c.some((q) => q.y < 0)) return true;
  return polygonsOverlap(c, boxPoly(STREET.carA)) || polygonsOverlap(c, boxPoly(STREET.carB));
}

function parked(p: Pose) {
  const s = STREET.space;
  const c = carCorners(p);
  return c.every((q) => q.x >= s.x0 && q.x <= s.x1 && q.y >= s.y0 && q.y <= s.y1) && Math.abs(deg(p.theta)) < 5;
}

export function CarDriver({ initialMode = "drive", lockMode = false }: { initialMode?: Mode; lockMode?: boolean }) {
  const [mode, setMode] = useState<Mode>(initialMode === "park" ? "park" : "drive");
  const start = mode === "park" ? STREET.start : DRIVE_START;
  const [pose, setPose] = useState<Pose>(start);
  const [steer, setSteer] = useState(mode === "park" ? 0 : 35);
  const [speed, setSpeed] = useState(mode === "park" ? -1 : 1);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<Status>("ok");
  const [trail, setTrail] = useState<XY[][]>([[{ x: start.x, y: start.y }]]);
  const acc = useRef(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();

  const delta = rad(steer);
  const R = turnRadius(delta, CAR.L);
  const omega = (speed * Math.tan(delta)) / CAR.L;
  const ack = ackermann(delta, CAR.L, CAR.track);

  const reset = (m: Mode = mode) => {
    const s = m === "park" ? STREET.start : DRIVE_START;
    setPose(s);
    setTrail([[{ x: s.x, y: s.y }]]);
    setStatus("ok");
    setPlaying(false);
    acc.current = 0;
  };

  useAnimationFrame((dt) => {
    acc.current += dt;
    let p = pose;
    let st: Status = status;
    let segs = trail;
    let n = 0;
    while (acc.current >= DT && n < 30) {
      acc.current -= DT;
      n++;
      let next = bicycleStep(p, speed, delta, CAR.L, DT);
      next = { ...next, theta: wrapAngle(next.theta) };
      if (mode === "park") {
        const out = next.x < 0.5 || next.x > FW - 0.5 || next.y > Y1 - 0.3;
        if (collides(next) || out) {
          st = "bump";
          break;
        }
        p = next;
        if (parked(p)) {
          st = "parked";
          break;
        }
      } else {
        // wrap around the edges of the lot
        const spanX = FW + 5;
        const spanY = Y1 - Y0 + 5;
        const wx = next.x > FW + 2.5 ? -spanX : next.x < -2.5 ? spanX : 0;
        const wy = next.y > Y1 + 2.5 ? -spanY : next.y < Y0 - 2.5 ? spanY : 0;
        if (wx || wy) {
          next = { ...next, x: next.x + wx, y: next.y + wy };
          segs = [...segs.slice(-3), []];
        }
        p = next;
      }
    }
    const last = segs[segs.length - 1];
    const tail = last[last.length - 1];
    if (!tail || Math.hypot(tail.x - p.x, tail.y - p.y) > 0.08) {
      const seg = [...last, { x: p.x, y: p.y }].slice(-600);
      segs = [...segs.slice(0, -1), seg];
    }
    setPose(p);
    setTrail(segs);
    if (st !== status) {
      setStatus(st);
      setPlaying(false);
    }
  }, playing && inView);

  // the next few metres along the current arc, in the direction the speed points (both if stopped)
  const ahead = (dir: number) => {
    const pts: XY[] = [];
    let p = pose;
    for (let i = 0; i <= 60; i++) {
      pts.push({ x: p.x, y: p.y });
      p = bicycleStep(p, dir, delta, CAR.L, 0.1);
    }
    return pts;
  };
  const dirs = speed > 0 ? [1] : speed < 0 ? [-1] : [1, -1];
  const centre = Number.isFinite(R) ? { x: pose.x - Math.sin(pose.theta) * R, y: pose.y + Math.cos(pose.theta) * R } : null;
  const centreVisible = centre && centre.x > 0 && centre.x < FW && centre.y > Y0 && centre.y < Y1;
  const carColor = status === "bump" ? C.b : status === "parked" ? C.good : C.ink;

  const statusText =
    status === "bump"
      ? "bump! press Reset"
      : status === "parked"
        ? "parked ✓"
        : mode === "park"
          ? `heading ${Math.abs(deg(pose.theta)).toFixed(0)}° off the kerb`
          : `${omega.toFixed(2)} rad/s`;

  return (
    <VizFrame
      title={mode === "park" ? "Try to park" : "Steering like a car"}
      hint={mode === "park" ? "Reverse into the space between the cars" : "Set steering and speed, then drive"}
      readouts={
        <>
          <Readout label="turning radius" value={Number.isFinite(R) ? `${Math.abs(R).toFixed(2)} m` : "∞ (straight)"} />
          <Readout
            label={mode === "park" ? "status" : "turn rate ω"}
            value={statusText}
            color={status === "bump" ? C.b : status === "parked" ? C.good : C.ink}
            big
          />
        </>
      }
      controls={
        <>
          <Slider label="Steering δ" value={steer} min={-35} max={35} step={1} onChange={setSteer} format={(x) => `${x > 0 ? "left " : x < 0 ? "right " : ""}${Math.abs(x)}°`} />
          <Slider label="Speed v" value={speed} min={-2} max={2} step={0.1} onChange={setSpeed} format={(x) => `${x.toFixed(1)} m/s${x < 0 ? " (reverse)" : ""}`} color={C.grad} />
          <div className="flex flex-wrap items-end gap-2">
            <VizButton variant="primary" onClick={() => setPlaying((p) => !p)} disabled={status !== "ok"}>
              {playing ? "Pause" : "Drive"}
            </VizButton>
            <VizButton onClick={() => reset()}>Reset</VizButton>
          </div>
          {!lockMode && (
            <Segmented
              options={[
                { value: "drive", label: "Open lot" },
                { value: "park", label: "Park it" },
              ]}
              value={mode}
              onChange={(m) => {
                setMode(m);
                setSteer(m === "park" ? 0 : 35);
                setSpeed(m === "park" ? -1 : 1);
                reset(m);
              }}
            />
          )}
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "where the next 6 m take it", shape: "line" },
            { color: C.ink3, label: "where it has been", shape: "line" },
            { color: C.ink2, label: "turning centre" },
            ...(mode === "park" ? [{ color: C.a, label: "the space" }] : []),
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A car-like robot seen from above, driving along an arc">
          <HatchDefs id={ids.hatch} />
          {mode === "drive" ? (
            <FloorGrid X={X} Y={Y} x0={0} x1={FW} y0={Y0} y1={Y1} step={1} />
          ) : (
            <g>
              <Obstacle {...worldRect({ x0: -0.5, y0: Y0 - 0.5, x1: FW + 0.5, y1: 0 }, X, Y)} hatchId={ids.hatch} />
              <line x1={0} x2={W} y1={Y(4.4)} y2={Y(4.4)} stroke={C.lineStrong} strokeDasharray="14 12" strokeWidth={1.5} />
              <rect {...worldRect(STREET.space, X, Y)} fill={C.surface} stroke={C.a} strokeWidth={2} strokeDasharray="6 5" />
              <Label x={X((STREET.space.x0 + STREET.space.x1) / 2)} y={Y(1.1) + 4} color={C.a} weight={600} size={12}>
                the space
              </Label>
              {[STREET.carA, STREET.carB].map((b, i) => (
                <g key={i}>
                  <Obstacle {...worldRect(b, X, Y)} hatchId={ids.hatch} rx={8} />
                  <Label x={X((b.x0 + b.x1) / 2)} y={Y(1.1) + 4} color={C.ink2} size={12}>
                    parked car
                  </Label>
                </g>
              ))}
              <Label x={8} y={Y(0) + 16} anchor="start" color={C.ink3} size={12}>
                kerb
              </Label>
            </g>
          )}

          {trail.map((seg, i) => (seg.length > 1 ? <path key={i} d={pathD(seg, X, Y)} fill="none" stroke={C.ink3} strokeWidth={2} /> : null))}
          {dirs.map((d) => (
            <path key={d} d={pathD(ahead(d), X, Y)} fill="none" stroke={C.signal} strokeWidth={2} strokeDasharray="6 5" opacity={speed === 0 ? 0.5 : 0.9} />
          ))}
          {centre && centreVisible && (
            <>
              <line x1={X(pose.x)} y1={Y(pose.y)} x2={X(centre.x)} y2={Y(centre.y)} stroke={C.ink3} strokeWidth={1.2} strokeDasharray="2 4" />
              <TurnCentre x={X(centre.x)} y={Y(centre.y)} label="" />
            </>
          )}
          <CarTop sx={X(pose.x)} sy={Y(pose.y)} theta={pose.theta} k={K} steerLeft={ack.left} steerRight={ack.right} color={carColor} />
        </svg>
      </div>
    </VizFrame>
  );
}
