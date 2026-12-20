"use client";

import { useRef, useState } from "react";
import { HatchDefs, Label, Readout, Segmented, VizButton, VizFrame, scaleLinear, useSvgDrag, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg, wrapAngle } from "@/lib/sim";
import { DEG, chain, ik2, type IkSolution } from "./kin";
import { ArmBase, ArmLink, GrabZone, Gripper, Hand, RevoluteJoint } from "./parts";

/**
 * To pick up the part, the gripper has to arrive at the right spot AND point the right way:
 * three numbers in a plane. A two-joint arm can reach the spot but can't choose the angle.
 * A third joint (a wrist) makes both possible.
 */

const W = 560;
const PX = 138;
const H = 330;
const X = scaleLinear([-1.45, W / PX - 1.45], [0, W]);
const Y = scaleLinear([-0.52, H / PX - 0.52], [H, 0]);
const TARGET = { x: 1.2, y: 0.4, phi: -90 * DEG };
const ARMS = {
  2: [1.0, 1.0],
  3: [1.0, 0.7, 0.3],
} as const;
const POS_TOL = 0.02;
const ANG_TOL = 3 * DEG;

type Mode = 2 | 3;

/** Solve for joint angles that put the hand at (hx, hy), staying on the same elbow branch as `prev`. */
function solve(mode: Mode, hx: number, hy: number, phi: number, prevT2: number) {
  const L: readonly number[] = ARMS[mode];
  const wrist = mode === 3 ? L[2] : 0;
  const wx = hx - wrist * Math.cos(phi);
  const wy = hy - wrist * Math.sin(phi);
  const res = ik2(wx, wy, L[0], L[1]);
  let s: IkSolution = res.solutions[0];
  if (res.solutions.length === 2) s = res.solutions.reduce((a, b) => (Math.abs(b.t2 - prevT2) < Math.abs(a.t2 - prevT2) ? b : a));
  const angles = mode === 3 ? [s.t1, s.t2, wrapAngle(phi - s.t1 - s.t2)] : [s.t1, s.t2];
  return angles;
}

const START_HAND = { x: 0.55, y: 1.25 };

export function PoseMatch({ joints = 2 }: { joints?: number }) {
  const [mode, setMode] = useState<Mode>(Number(joints) === 3 ? 3 : 2);
  const [angles, setAngles] = useState<number[]>(() => solve(Number(joints) === 3 ? 3 : 2, START_HAND.x, START_HAND.y, 20 * DEG, -1));
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const L = ARMS[mode];
  const { pts, abs } = chain(angles, [...L]);
  const hand = pts[pts.length - 1];
  const phi = abs[abs.length - 1];
  const S = pts.map((p) => ({ x: X(p.x), y: Y(p.y) }));
  const handS = S[S.length - 1];

  const posErr = Math.hypot(hand.x - TARGET.x, hand.y - TARGET.y);
  const angErr = Math.abs(wrapAngle(phi - TARGET.phi));
  const done = posErr <= POS_TOL + 1e-9 && angErr <= ANG_TOL + 1e-9;

  const moveHand = useSvgDrag(svg, (p) => {
    let hx = X.invert(p.x);
    let hy = Y.invert(p.y);
    if (Math.hypot(hx - TARGET.x, hy - TARGET.y) < 0.04) {
      hx = TARGET.x;
      hy = TARGET.y;
    }
    setAngles(solve(mode, hx, hy, phi, angles[1]));
  });
  const turn = useSvgDrag(svg, (p) => {
    let a = Math.atan2(Y.invert(p.y) - hand.y, X.invert(p.x) - hand.x);
    if (Math.abs(wrapAngle(a - TARGET.phi)) < 5 * DEG) a = TARGET.phi;
    setAngles(solve(3, hand.x, hand.y, a, angles[1]));
  });

  const switchMode = (m: Mode) => {
    setMode(m);
    setAngles(solve(m, hand.x, hand.y, phi, angles[1]));
  };

  const ring = 48;
  const th = { x: handS.x + Math.cos(phi) * ring, y: handS.y - Math.sin(phi) * ring };
  const tS = { x: X(TARGET.x), y: Y(TARGET.y) };

  return (
    <VizFrame
      title="Reach it, and point the right way"
      hint={mode === 3 ? "Drag the gripper · drag the orange handle to turn it" : "Drag the gripper onto the target"}
      readouts={
        <>
          <Readout label="joints" value={mode} color={C.signal} />
          <Readout label="position off by" value={`${(posErr * 100).toFixed(0)} cm`} color={posErr <= POS_TOL ? C.good : C.b} />
          <Readout label="angle off by" value={`${deg(angErr).toFixed(0)}°`} color={angErr <= ANG_TOL ? C.good : C.b} />
          {done && <Readout label="" value="✓ ready to grip" color={C.good} big />}
        </>
      }
      controls={
        <>
          <Segmented
            label="Joints in the arm"
            options={[
              { value: 2, label: "2: shoulder, elbow" },
              { value: 3, label: "3: plus a wrist" },
            ]}
            value={mode}
            onChange={switchMode}
          />
          <div className="flex items-end">
            <VizButton onClick={() => setAngles(solve(mode, START_HAND.x, START_HAND.y, 20 * DEG, -1))}>Reset</VizButton>
          </div>
        </>
      }
      caption="The blue outline is where the gripper must be to pick up the part: at the dot, pointing straight down."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="An arm trying to match a gripper pose">
        <HatchDefs id={ids.hatch} />
        {[-1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5].map((g) => (
          <line key={`v${g}`} x1={X(g)} x2={X(g)} y1={0} y2={H} stroke={C.line} strokeWidth={0.6} />
        ))}
        {[-0.5, 0, 0.5, 1, 1.5, 2].map((g) => (
          <line key={`h${g}`} y1={Y(g)} y2={Y(g)} x1={0} x2={W} stroke={C.line} strokeWidth={0.6} />
        ))}

        {/* the part on its stand, and the gripper pose that would pick it up */}
        <rect x={tS.x - 9} y={tS.y + 2} width={18} height={Y(0.02) - tS.y - 2} rx={2} fill={C.a} opacity={0.85} />
        <line x1={tS.x - 30} x2={tS.x + 30} y1={Y(0.02)} y2={Y(0.02)} stroke={C.ink2} strokeWidth={2} />
        <rect x={tS.x - 30} y={Y(0.02)} width={60} height={8} fill={`url(#${ids.hatch})`} />
        <Gripper x={tS.x} y={tS.y} angle={TARGET.phi} color={C.a} dashed scale={1.5} />
        <circle cx={tS.x} cy={tS.y} r={4} fill={C.a} />
        <Label x={tS.x + 30} y={tS.y - 30} anchor="start" color={C.a} weight={600} size={12}>
          target
        </Label>

        <ArmBase x={S[0].x} y={S[0].y + 8} hatchId={ids.hatch} />
        {S.slice(0, -1).map((a, i) => (
          <ArmLink key={i} a={a} b={S[i + 1]} width={i === S.length - 2 && mode === 3 ? 10 : 12} />
        ))}
        {S.slice(0, -1).map((a, i) => (
          <RevoluteJoint key={`j${i}`} x={a.x} y={a.y} r={i === 2 ? 7 : 8} />
        ))}
        <Gripper x={handS.x} y={handS.y} angle={phi} scale={1.5} />

        {mode === 3 && (
          <>
            <line x1={handS.x} y1={handS.y} x2={th.x} y2={th.y} stroke={C.signal} strokeWidth={1.5} strokeDasharray="2 3" />
            <g {...turn.handlers}>
              <GrabZone x={th.x} y={th.y} r={16} />
              <circle cx={th.x} cy={th.y} r={turn.dragging ? 8 : 6.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
            </g>
          </>
        )}
        <g {...moveHand.handlers}>
          <GrabZone x={handS.x} y={handS.y} r={22} />
          <Hand x={handS.x} y={handS.y} r={moveHand.dragging ? 8 : 6.5} />
        </g>
      </svg>
    </VizFrame>
  );
}
