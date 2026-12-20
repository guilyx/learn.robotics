"use client";

import { useEffect, useRef, useState } from "react";
import {
  Arrow,
  Label,
  Legend,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { PlaneRear, PlaneTop } from "./parts";
import { G, toRad, turnRadius } from "./flight";

/**
 * A plane turns by banking. Left: the turn from above, to scale. Right: the plane from behind,
 * its lift tilted with the wings. The upright part of the lift holds the plane up; the sideways
 * part pulls it round the turn.
 */

const W = 560;
const H = 320;
const PPM = 1.6; // px per metre in the top view
const VIEW = { x0: 12, x1: 330, y0: 12, y1: H - 12 };
const START = { x: 171, y: H - 40 }; // where the turn starts (bottom of the circle)
const RX = 462;
const RY = 200;
const LIFT_PX = 72; // lift arrow for one weight

export function BankedTurn({ initialBank = 30, initialSpeed = 15 }: { initialBank?: number; initialSpeed?: number }) {
  const [bank, setBank] = useState(Number(initialBank));
  const [v, setV] = useState(Number(initialSpeed));
  const [t, setT] = useState(0);
  const reduced = usePrefersReducedMotion();
  const [playing, setPlaying] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);

  useEffect(() => {
    if (reduced) setPlaying(false);
  }, [reduced]);

  const r = turnRadius(v, bank);
  const lap = (2 * Math.PI * r) / v;
  const n = 1 / Math.cos(toRad(bank));
  // circle centre above the start point; the plane flies counter-clockwise (a left turn)
  const rp = r * PPM;
  const cx = START.x;
  const cy = START.y - rp;
  const at = (time: number) => {
    const a = (time / lap) * 2 * Math.PI; // angle travelled
    return { a, x: cx + rp * Math.sin(a), y: cy + rp * Math.cos(a) };
  };
  const inside = (p: { x: number; y: number }) => p.x > VIEW.x0 - 20 && p.x < VIEW.x1 + 20 && p.y > VIEW.y0 - 20 && p.y < VIEW.y1 + 20;
  // the plane flies the visible part of the turn, then starts again (wide turns leave the view)
  useAnimationFrame((dt) => setT((x) => (x + dt >= lap || !inside(at(x + dt)) ? 0 : x + dt)), playing && inView);
  const { a: ang, x: px, y: py } = at(t);
  const heading = ang; // world heading, counter-clockwise from +x

  const b = toRad(bank);
  const liftLen = n * LIFT_PX;
  const lift = { x: RX - Math.sin(b) * liftLen, y: RY - Math.cos(b) * liftLen };

  return (
    <VizFrame
      title="Turning by banking"
      hint="Change the bank and the speed"
      readouts={
        <>
          <Readout label="turn radius" value={`${r < 1000 ? r.toFixed(0) : (r / 1000).toFixed(1) + " k"} m`} color={C.signal} big />
          <Readout label="one full circle" value={`${lap.toFixed(0)} s`} />
          <Readout label="lift needed" value={`${n.toFixed(2)} × weight`} color={C.a} />
        </>
      }
      controls={
        <>
          <Slider label="Bank angle" value={bank} min={5} max={60} step={1} onChange={setBank} format={(x) => `${x.toFixed(0)}°`} />
          <Slider label="Airspeed" value={v} min={10} max={30} step={0.5} onChange={setV} format={(x) => `${x.toFixed(1)} m/s`} />
          <div className="flex items-end gap-2">
            <VizButton onClick={() => setPlaying((p) => !p)}>{playing ? "Pause" : "Play"}</VizButton>
          </div>
        </>
      }
      caption={
        <Legend
          items={[
            { color: C.signal, label: "the turn, to scale (grid squares are 25 m)", shape: "line" },
            { color: C.a, label: "lift", shape: "line" },
            { color: C.grad, label: "the part of the lift that turns the plane", shape: "line" },
          ]}
        />
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A plane's turn from above, and the plane from behind with its lift">
          <defs>
            <clipPath id="banked-turn-view">
              <rect x={VIEW.x0} y={VIEW.y0} width={VIEW.x1 - VIEW.x0} height={VIEW.y1 - VIEW.y0} rx={10} />
            </clipPath>
          </defs>
          <rect x={VIEW.x0} y={VIEW.y0} width={VIEW.x1 - VIEW.x0} height={VIEW.y1 - VIEW.y0} rx={10} fill="none" stroke={C.line} />
          <g clipPath="url(#banked-turn-view)">
            {Array.from({ length: 10 }, (_, i) => (
              <g key={i}>
                <line x1={START.x + (i - 5) * 25 * PPM} x2={START.x + (i - 5) * 25 * PPM} y1={VIEW.y0} y2={VIEW.y1} stroke={C.line} />
                <line x1={VIEW.x0} x2={VIEW.x1} y1={START.y - (i - 1) * 25 * PPM} y2={START.y - (i - 1) * 25 * PPM} stroke={C.line} />
              </g>
            ))}
            <circle cx={cx} cy={cy} r={rp} fill="none" stroke={C.signal} strokeWidth={2.2} strokeDasharray="7 5" />
            {rp < 400 && (
              <>
                <line x1={cx} y1={cy} x2={START.x} y2={START.y} stroke={C.ink3} strokeDasharray="3 4" />
                <circle cx={cx} cy={cy} r={3} fill={C.ink3} />
              </>
            )}
            <PlaneTop x={px} y={py} heading={heading} size={13} />
          </g>
          <Label x={VIEW.x0 + 8} y={VIEW.y0 + 18} anchor="start" size={12} color={C.ink3}>
            from above
          </Label>

          {/* from behind */}
          <Label x={RX} y={28} size={12} color={C.ink3}>
            from behind
          </Label>
          <PlaneRear x={RX} y={RY} bank={-b} span={50} color={C.ink2} />
          <line x1={RX} x2={RX} y1={RY} y2={RY - Math.cos(b) * liftLen} stroke={C.ink2} strokeWidth={1.6} strokeDasharray="4 4" />
          <Arrow from={{ x: RX, y: RY - Math.cos(b) * liftLen }} to={lift} color={C.grad} width={3} head={10} />
          <Arrow from={{ x: RX, y: RY }} to={lift} color={C.a} width={3.2} head={11} />
          <Arrow from={{ x: RX, y: RY }} to={{ x: RX, y: RY + LIFT_PX }} color={C.ink} width={2.6} head={10} />
          <Label x={lift.x - 6} y={lift.y + 18} anchor="end" size={12} weight={600} color={C.a}>
            lift
          </Label>
          <Label x={RX + 8} y={RY - Math.cos(b) * liftLen + 14} anchor="start" size={12} color={C.ink2}>
            holds it up
          </Label>
          <Label x={(RX + lift.x) / 2} y={RY - Math.cos(b) * liftLen - 10} size={12} weight={600} color={C.gradInk}>
            turns it
          </Label>
          <Label x={RX + 8} y={RY + LIFT_PX - 4} anchor="start" size={12} color={C.ink2}>
            weight
          </Label>
          <text x={RX} y={H - 16} textAnchor="middle" fontSize={12} fill={C.ink3}>
            g = {G} m/s²
          </text>
        </svg>
      </div>
    </VizFrame>
  );
}
