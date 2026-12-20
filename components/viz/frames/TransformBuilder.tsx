"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  FrameAxes,
  Label,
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
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import type { Vec } from "@/lib/sim";
import { arcPath, fmtDeg, fmtP, rot } from "./maths";
import { MatrixView } from "./MatrixView";

/**
 * Build a transform from θ, x and y and watch a robot and its lidar points move from the
 * robot's frame into the world. Toggle the order: rotate-then-shift turns the robot on the
 * spot; shift-then-rotate swings it round the world origin.
 */

const W = 560;
const PX = 54;
const XD: [number, number] = [-3.4, 5.4];
const YD: [number, number] = [-2.0, 4.6];
const PADX = (W - (XD[1] - XD[0]) * PX) / 2;
const H = Math.round((YD[1] - YD[0]) * PX + 20);
const X = scaleLinear(XD, [PADX, W - PADX]);
const Y = scaleLinear(YD, [H - 10, 10]);

// Lidar hits on a corner, in the robot's own frame: a wall ahead and a wall to the left.
const SHAPE: Vec[] = [
  ...Array.from({ length: 7 }, (_, i) => ({ x: 1.4, y: -0.6 + i * 0.2 })),
  ...Array.from({ length: 5 }, (_, i) => ({ x: 0.4 + i * 0.2, y: 0.6 })),
];

type Order = "rs" | "sr";

/** Pose of the robot frame after `u` of the two moves (0 = start, 1 = after the first, 2 = done). */
function poseAt(order: Order, th: number, t: Vec, u: number) {
  if (order === "rs") {
    if (u <= 1) return { x: 0, y: 0, theta: th * u };
    const k = u - 1;
    return { x: t.x * k, y: t.y * k, theta: th };
  }
  if (u <= 1) return { x: t.x * u, y: t.y * u, theta: 0 };
  const a = th * (u - 1);
  const o = rot(t, a);
  return { x: o.x, y: o.y, theta: a };
}

const place = (pose: { x: number; y: number; theta: number }, p: Vec) => {
  const r = rot(p, pose.theta);
  return { x: pose.x + r.x, y: pose.y + r.y };
};

function Shape({ pose, faint, dashed }: { pose: { x: number; y: number; theta: number }; faint?: boolean; dashed?: boolean }) {
  const pts = SHAPE.map((p) => place(pose, p));
  const fill = faint ? mix(C.a, 0.32) : C.a;
  return (
    <g>
      {faint ? (
        <circle cx={X(pose.x)} cy={Y(pose.y)} r={12} fill="none" stroke={C.ink3} strokeWidth={1.4} strokeDasharray={dashed ? "3 3" : undefined} />
      ) : (
        <RobotGlyph x={X(pose.x)} y={Y(pose.y)} theta={pose.theta} r={12} />
      )}
      {pts.map((p, i) => (
        <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={faint ? 3 : 4} fill={fill} stroke={faint ? "none" : C.surface} strokeWidth={1.2} />
      ))}
    </g>
  );
}

export function TransformBuilder({ theta0 = 60, x0 = 2.5, y0 = 1.0 }: { theta0?: number; x0?: number; y0?: number }) {
  const [deg, setDeg] = useState(Number(theta0));
  const [tx, setTx] = useState(Number(x0));
  const [ty, setTy] = useState(Number(y0));
  const [order, setOrder] = useState<Order>("rs");
  const [u, setU] = useState(2);
  const [playing, setPlaying] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();

  useAnimationFrame((dt) => {
    setU((v) => {
      const n = v + dt / 1.1;
      if (n >= 2) {
        setPlaying(false);
        return 2;
      }
      return n;
    });
  }, playing && inView);

  const th = (deg * Math.PI) / 180;
  const t = { x: tx, y: ty };
  const final = poseAt(order, th, t, 2);
  const mid = poseAt(order, th, t, 1);
  const now = poseAt(order, th, t, u);
  const c = Math.cos(th);
  const s = Math.sin(th);
  const O = { x: X(0), y: Y(0) };
  const reset = (f: () => void) => {
    f();
    setPlaying(false);
    setU(2);
  };

  // The moves, drawn in yellow (motion). The shift arrow stops short of the robot so its head shows.
  const tr = Math.hypot(t.x, t.y);
  const tEnd = (() => {
    const len = tr * PX;
    if (len < 20) return { x: X(t.x), y: Y(t.y) };
    const k = (len - 15) / len;
    return { x: X(t.x * k), y: Y(t.y * k) };
  })();
  const ta = Math.atan2(t.y, t.x);
  const moves =
    order === "rs" ? (
      <g>
        {Math.abs(deg) > 2 && <path d={arcPath(O.x, O.y, 0.75 * PX, 0, th)} fill="none" stroke={C.grad} strokeWidth={2.2} strokeDasharray="5 4" />}
        <Arrow from={O} to={tEnd} color={C.grad} width={2.2} dashed />
      </g>
    ) : (
      <g>
        <Arrow from={O} to={tEnd} color={C.grad} width={2.2} dashed />
        {Math.abs(deg) > 2 && tr > 0.1 && <path d={arcPath(O.x, O.y, tr * PX, ta, ta + th)} fill="none" stroke={C.grad} strokeWidth={2.2} strokeDasharray="5 4" />}
      </g>
    );

  return (
    <VizFrame
      title="Rotate, then shift"
      hint="Set θ, x and y · switch the order"
      readouts={
        <>
          <Readout label="robot ends up at" value={`${fmtP(final)} m`} color={C.signal} big />
          <Readout label="facing" value={fmtDeg(final.theta)} color={C.signal} />
        </>
      }
      controls={
        <>
          <Slider label="Turn θ" value={deg} min={-180} max={180} step={5} onChange={(v) => reset(() => setDeg(v))} format={(v) => `${v.toFixed(0)}°`} />
          <Segmented
            label="Order"
            options={[
              { value: "rs", label: "Rotate, then shift" },
              { value: "sr", label: "Shift, then rotate" },
            ]}
            value={order}
            onChange={(v) => reset(() => setOrder(v))}
          />
          <Slider label="Shift x" value={tx} min={-1} max={4} step={0.1} onChange={(v) => reset(() => setTx(v))} format={(v) => `${v.toFixed(1)} m`} color={C.grad} />
          <Slider label="Shift y" value={ty} min={-1} max={3} step={0.1} onChange={(v) => reset(() => setTy(v))} format={(v) => `${v.toFixed(1)} m`} color={C.grad} />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={playing}
              onClick={() => {
                if (reduced) return setU(2);
                setU(0);
                setPlaying(true);
              }}
            >
              Play the two moves
            </VizButton>
          </div>
        </>
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A robot and its lidar points moved from the robot frame into the world by a rotation and a shift, in either order">
          <defs>
            <clipPath id={`${ids.hatch}-clip`}>
              <rect x={X(XD[0])} y={Y(YD[1])} width={X(XD[1]) - X(XD[0])} height={Y(YD[0]) - Y(YD[1])} />
            </clipPath>
          </defs>
          {Array.from({ length: 9 }, (_, i) => i - 3).map((g) => (
            <line key={`v${g}`} x1={X(g)} x2={X(g)} y1={Y(YD[0])} y2={Y(YD[1])} stroke={C.line} />
          ))}
          {Array.from({ length: 7 }, (_, i) => i - 2).map((g) => (
            <line key={`h${g}`} y1={Y(g)} y2={Y(g)} x1={X(XD[0])} x2={X(XD[1])} stroke={C.line} />
          ))}
          <line x1={X(XD[0])} x2={X(XD[1])} y1={O.y} y2={O.y} stroke={C.lineStrong} />
          <line y1={Y(YD[0])} y2={Y(YD[1])} x1={O.x} x2={O.x} stroke={C.lineStrong} />
          <g clipPath={`url(#${ids.hatch}-clip)`}>
            {moves}
            <Shape pose={{ x: 0, y: 0, theta: 0 }} faint />
            <Shape pose={mid} faint dashed />
            <Shape pose={now} />
            <FrameAxes x={X(now.x)} y={Y(now.y)} theta={now.theta} length={34} label="" />
          </g>
          <Label x={O.x - 8} y={O.y + 26} anchor="end" color={C.ink3} size={12}>
            start
          </Label>
          <Label x={X(mid.x) + (order === "rs" ? -8 : 0)} y={Y(mid.y) + (order === "rs" ? 40 : 26)} anchor={order === "rs" ? "end" : "middle"} color={C.ink3} size={12}>
            {order === "rs" ? "" : "after the shift"}
          </Label>
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-5 py-4 text-sm text-ink-2">
        <MatrixView
          label="T ="
          values={[
            [c, -s, final.x],
            [s, c, final.y],
            [0, 0, 1],
          ]}
          rowDigits={[2, 2, 0]}
          cellColors={[
            [C.axisX, C.axisY, C.signal],
            [C.axisX, C.axisY, C.signal],
            [C.ink3, C.ink3, C.ink3],
          ]}
          captions={[
            { text: "x axis", color: C.axisX },
            { text: "y axis", color: C.axisY },
            { text: "origin", color: C.signal },
          ]}
        />
        <p className="max-w-[30ch] leading-snug">
          {order === "rs"
            ? "Rotate, then shift: the last column is exactly the shift you set."
            : "Shift, then rotate: the shift gets turned too, so the robot swings round the world's origin."}
        </p>
      </div>
    </VizFrame>
  );
}
