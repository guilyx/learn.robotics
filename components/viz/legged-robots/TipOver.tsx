"use client";

import { useRef, useState } from "react";
import { HatchDefs, Label, Readout, Slider, VizFrame, clamp, scaleLinear, useSvgDrag, useReadableFontSize, useSvgIds } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { centreOfMass, legIK, rnd, type XY } from "./legged";
import { ComMark, SideLeg } from "./parts";

/**
 * A four-legged robot with an arm on its back, seen from the side. The centre of mass is the
 * mass-weighted average of the parts. Reach out with a heavy load and it moves forwards; once it
 * passes the front feet, the robot tips over.
 */

const W = 560;
const H = 290;
const PX = 270; // pixels per metre, the same on x and y
const X = scaleLinear([-0.6, -0.6 + W / PX], [0, W]);
const Y = scaleLinear([-0.12, -0.12 + H / PX], [H, 0]);
const P = (p: XY) => ({ x: X(p.x), y: Y(p.y) });

export const BODY = { m: 10, x0: -0.32, x1: 0.32, y0: 0.42, y1: 0.56 };
export const FEET = { hind: -0.25, front: 0.25 };
export const SHOULDER = { x: 0.25, y: 0.56 };
export const ARM = { l1: 0.4, l2: 0.4, m1: 1, m2: 1 };
const LEG = { l1: 0.24, l2: 0.24 };

/** Elbow-up IK for the arm; the hand stays within reach and above the ground. */
function arm(target: XY) {
  const ik = legIK(SHOULDER, target, ARM.l1, ARM.l2, false);
  // legIK's "knee forward" bends the elbow up for a forward reach
  return { elbow: ik.knee, hand: ik.foot };
}

export function TipOver({ load = 2 }: { load?: number }) {
  const [m, setM] = useState(Number(load));
  const [target, setTarget] = useState<XY>({ x: 0.85, y: 0.5 });
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(12, 18);
  const drag = useSvgDrag(svg, (p) => {
    setTarget({ x: clamp(X.invert(p.x), -0.2, 1.4), y: clamp(Y.invert(p.y), 0.08, 1.0) });
  });

  const { elbow, hand } = arm(target);
  const parts = [
    { m: BODY.m, x: 0, y: (BODY.y0 + BODY.y1) / 2, name: "body" },
    { m: ARM.m1, x: (SHOULDER.x + elbow.x) / 2, y: (SHOULDER.y + elbow.y) / 2, name: "upper arm" },
    { m: ARM.m2, x: (elbow.x + hand.x) / 2, y: (elbow.y + hand.y) / 2, name: "forearm" },
    { m, x: hand.x, y: hand.y - 0.06, name: "load" },
  ];
  const com = centreOfMass(parts);
  const toFront = FEET.front - com.x;
  const toHind = com.x - FEET.hind;
  const margin = Math.min(toFront, toHind);
  const stable = margin > 0;

  const hipF = { x: FEET.front, y: BODY.y0 };
  const hipH = { x: FEET.hind, y: BODY.y0 };
  // bend the legs a little so they read as legs
  const bendKnee = (hip: XY, foot: XY) => legIK(hip, { x: foot.x, y: foot.y + 0.06 }, LEG.l1, LEG.l2, true);
  const kF = bendKnee(hipF, { x: FEET.front, y: 0 });
  const kH = bendKnee(hipH, { x: FEET.hind, y: 0 });

  const comP = P(com);
  const handP = P(hand);
  const boxS = 0.05 + 0.012 * m; // load box size grows with mass
  const status = stable
    ? `${(margin * 100).toFixed(0)} cm inside the feet`
    : `${(-margin * 100).toFixed(0)} cm past the ${toFront < 0 ? "front" : "hind"} feet`;

  return (
    <VizFrame
      title="Where is the weight?"
      hint="Drag the hand"
      readouts={
        <>
          <Readout label="centre of mass" value={`${com.x >= 0 ? "+" : "−"}${Math.abs(com.x).toFixed(2)} m`} />
          <Readout label="balance" value={stable ? status : `tips over: ${status}`} color={stable ? C.good : C.b} big />
        </>
      }
      controls={
        <Slider label="Load in the hand" value={m} min={0} max={5} step={0.5} onChange={setM} format={(v) => `${v.toFixed(1)} kg`} />
      }
      caption="Body 10 kg, each arm link 1 kg, plus the load. The legs are light, so they're left out. The quartered circle is the centre of mass (CoM); the dashed line drops from it to the ground. The blue band is the ground between the feet."
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A legged robot with an arm; its centre of mass moves as the arm reaches">
          <g ref={fsRef} />
        <HatchDefs id={ids.hatch} />
        <rect x={0} y={Y(0)} width={W} height={H - Y(0)} fill={C.surface2} />
        <rect x={0} y={Y(0)} width={W} height={H - Y(0)} fill={`url(#${ids.hatch})`} />
        <line x1={0} x2={W} y1={Y(0)} y2={Y(0)} stroke={C.ink2} strokeWidth={1.6} />
        {/* support: the ground between the feet */}
        <rect x={X(FEET.hind)} y={Y(0) - 4} width={X(FEET.front) - X(FEET.hind)} height={8} rx={4} fill={mix(C.a, 0.35)} stroke={C.a} strokeWidth={1.4} />

        {/* legs and body */}
        <SideLeg hip={P(hipH)} knee={P(kH.knee)} foot={P({ x: FEET.hind, y: 0 })} width={7} />
        <SideLeg hip={P(hipF)} knee={P(kF.knee)} foot={P({ x: FEET.front, y: 0 })} width={7} />
        <rect
          x={X(BODY.x0)}
          y={Y(BODY.y1)}
          width={X(BODY.x1) - X(BODY.x0)}
          height={Y(BODY.y0) - Y(BODY.y1)}
          rx={10}
          fill={C.surface}
          stroke={C.ink}
          strokeWidth={2.2}
        />
        <Label x={X(-0.12)} y={Y(0.49) + 5} color={C.ink3} size={fs}>
          10 kg
        </Label>

        {/* the arm */}
        <SideLeg hip={P(SHOULDER)} knee={P(elbow)} foot={handP} width={7} footColor={C.signal} />
        {m > 0 && (
          <g>
            <line x1={rnd(handP.x)} x2={rnd(handP.x)} y1={rnd(handP.y)} y2={rnd(handP.y + 10)} stroke={C.ink2} strokeWidth={1.5} />
            <rect
              x={rnd(handP.x - (boxS * PX) / 2)}
              y={rnd(handP.y + 10)}
              width={rnd(boxS * PX)}
              height={rnd(boxS * PX * 0.8)}
              rx={3}
              fill={C.surface3}
              stroke={C.ink}
              strokeWidth={1.8}
            />
            <Label x={handP.x + (boxS * PX) / 2 + 6} y={handP.y + 10 + boxS * PX * 0.5} anchor="start" color={C.ink2} size={fs} mono>
              {m.toFixed(1)} kg
            </Label>
          </g>
        )}

        {/* centre of mass and its plumb line */}
        <line x1={rnd(comP.x)} x2={rnd(comP.x)} y1={rnd(comP.y)} y2={Y(0)} stroke={stable ? C.ink2 : C.b} strokeWidth={1.6} strokeDasharray="4 4" />
        <circle cx={rnd(comP.x)} cy={Y(0)} r={4} fill={stable ? C.ink : C.b} />
        <ComMark x={comP.x} y={comP.y} r={9} color={stable ? C.ink : C.b} />
        <Label x={comP.x + 14} y={comP.y + 4} anchor="start" color={stable ? C.ink : C.b} size={fs} weight={600}>
          CoM
        </Label>

        {/* drag handle */}
        <g {...drag.handlers}>
          <circle cx={rnd(handP.x)} cy={rnd(handP.y)} r={22} fill="transparent" />
          <circle cx={rnd(handP.x)} cy={rnd(handP.y)} r={12} fill="none" stroke={C.signal} strokeWidth={2} strokeDasharray="4 3" />
        </g>
      </svg>
    </VizFrame>
  );
}
