"use client";

import { useRef, useState } from "react";
import { HatchDefs, Label, Readout, Segmented, Slider, VizFrame, clamp, scaleLinear, useSvgDrag, useSvgIds } from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg, wrapAngle } from "@/lib/sim";
import { DEG } from "./kin";
import { ArmBase, ArmLink, FixedJoint, Gripper, Hand, PrismaticLink, RevoluteJoint } from "./parts";

/**
 * A three-joint planar arm. Switch each joint between revolute (turns), prismatic (slides)
 * and fixed (welded solid), then move it. The degrees of freedom are the joints that can still move.
 */

type Kind = "revolute" | "prismatic" | "fixed";
type Joint = { kind: Kind; angle: number; ext: number };

const W = 560;
const PX = 128;
const H = 330;
const X = scaleLinear([-W / 2 / PX, W / 2 / PX], [0, W]);
const Y = scaleLinear([-0.34, H / PX - 0.34], [H, 0]);
const LEN = [0.9, 0.65, 0.4]; // link lengths for revolute / fixed joints
const SLEEVE = 0.36; // a prismatic link is its sleeve plus however far the rod slides out
const MAX_EXT = 0.4;
const LIMIT = [
  [0, 180],
  [-150, 150],
  [-150, 150],
];

const START: Joint[] = [
  { kind: "revolute", angle: 62 * DEG, ext: 0.15 },
  { kind: "prismatic", angle: -38 * DEG, ext: 0.18 },
  { kind: "revolute", angle: -52 * DEG, ext: 0.1 },
];

function geometry(joints: Joint[]) {
  const pts = [{ x: 0, y: 0 }];
  const abs: number[] = [];
  let phi = 0;
  joints.forEach((j, i) => {
    phi += j.angle;
    const len = j.kind === "prismatic" ? SLEEVE + j.ext : LEN[i];
    const p = pts[i];
    pts.push({ x: p.x + len * Math.cos(phi), y: p.y + len * Math.sin(phi) });
    abs.push(phi);
  });
  return { pts, abs };
}

export function JointChain() {
  const [joints, setJoints] = useState<Joint[]>(START);
  const svg = useRef<SVGSVGElement>(null);
  const activeRef = useRef<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const ids = useSvgIds();
  const { pts, abs } = geometry(joints);
  const S = pts.map((p) => ({ x: X(p.x), y: Y(p.y) }));
  const dof = joints.filter((j) => j.kind !== "fixed").length;

  const update = (i: number, patch: Partial<Joint>) => setJoints((js) => js.map((j, k) => (k === i ? { ...j, ...patch } : j)));

  const drag = useSvgDrag(
    svg,
    (p) => {
      const i = activeRef.current;
      if (i === null) return;
      const j = joints[i];
      const from = pts[i];
      const wx = X.invert(p.x) - from.x;
      const wy = Y.invert(p.y) - from.y;
      if (j.kind === "revolute") {
        const prev = i === 0 ? 0 : abs[i - 1];
        const rel = deg(wrapAngle(Math.atan2(wy, wx) - prev));
        update(i, { angle: clamp(rel, LIMIT[i][0], LIMIT[i][1]) * DEG });
      } else if (j.kind === "prismatic") {
        const along = wx * Math.cos(abs[i]) + wy * Math.sin(abs[i]);
        update(i, { ext: clamp(along - SLEEVE, 0, MAX_EXT) });
      }
    },
    () => {
      activeRef.current = null;
      setActive(null);
    },
  );

  const config = joints
    .map((j) => (j.kind === "revolute" ? `${Math.round(deg(j.angle))}°` : j.kind === "prismatic" ? `${j.ext.toFixed(2)} m` : null))
    .filter(Boolean)
    .join(", ");

  return (
    <VizFrame
      title="Joints and links"
      hint="Change each joint's type · drag a link to move its joint"
      readouts={
        <>
          <Readout label="degrees of freedom" value={dof} color={C.signal} big />
          <Readout label="joint values" value={dof ? `(${config})` : "none: it's a statue"} color={C.ink2} />
        </>
      }
      controls={
        <>
          {joints.map((j, i) => (
            <div key={i} className="contents">
              <Segmented
                label={`Joint ${i + 1}`}
                options={[
                  { value: "revolute", label: "Revolute" },
                  { value: "prismatic", label: "Prismatic" },
                  { value: "fixed", label: "Fixed" },
                ]}
                value={j.kind}
                onChange={(k) => update(i, { kind: k })}
              />
              {j.kind === "revolute" ? (
                <Slider
                  label={`Joint ${i + 1} turns to`}
                  value={Math.round(deg(j.angle))}
                  min={LIMIT[i][0]}
                  max={LIMIT[i][1]}
                  step={1}
                  onChange={(v) => update(i, { angle: v * DEG })}
                  format={(v) => `${v.toFixed(0)}°`}
                />
              ) : j.kind === "prismatic" ? (
                <Slider
                  label={`Joint ${i + 1} slides out`}
                  value={j.ext}
                  min={0}
                  max={MAX_EXT}
                  step={0.01}
                  onChange={(v) => update(i, { ext: v })}
                  format={(v) => `${v.toFixed(2)} m`}
                />
              ) : (
                <div className="flex items-end pb-1 text-sm text-ink-3">Joint {i + 1} is welded solid. It can&apos;t move.</div>
              )}
            </div>
          ))}
        </>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A three-joint arm whose joints can turn, slide or be fixed">
        <HatchDefs id={ids.hatch} />
        {[-2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5].map((g) => (
          <line key={`v${g}`} x1={X(g)} x2={X(g)} y1={0} y2={H} stroke={C.line} strokeWidth={0.6} />
        ))}
        {[0, 0.5, 1, 1.5, 2, 2.5].map((g) => (
          <line key={`h${g}`} y1={Y(g)} y2={Y(g)} x1={0} x2={W} stroke={C.line} strokeWidth={0.6} />
        ))}
        <ArmBase x={S[0].x} y={S[0].y + 8} hatchId={ids.hatch} />

        {joints.map((j, i) =>
          j.kind === "prismatic" ? (
            <PrismaticLink key={i} a={S[i]} tip={S[i + 1]} angle={abs[i]} sleeve={SLEEVE * PX} />
          ) : (
            <ArmLink key={i} a={S[i]} b={S[i + 1]} />
          ),
        )}
        {joints.map((j, i) =>
          j.kind === "revolute" ? (
            <RevoluteJoint key={`j${i}`} x={S[i].x} y={S[i].y} />
          ) : j.kind === "fixed" ? (
            <FixedJoint key={`j${i}`} x={S[i].x} y={S[i].y} angle={abs[i]} />
          ) : null,
        )}
        <Gripper x={S[3].x} y={S[3].y} angle={abs[2]} />

        {/* joint numbers, set off to the side of each joint */}
        {joints.map((_, i) => {
          const a = abs[i] + Math.PI / 2;
          const off = i === 0 ? 30 : 24;
          return (
            <Label key={`n${i}`} x={S[i].x + Math.cos(a) * off} y={S[i].y - Math.sin(a) * off + 4} color={C.ink3} size={12} weight={600} mono>
              {i + 1}
            </Label>
          );
        })}

        {/* drag targets: grab a link anywhere to move the joint at its start */}
        {joints.map((j, i) =>
          j.kind === "fixed" ? null : (
            <line
              key={`d${i}`}
              x1={S[i].x + (S[i + 1].x - S[i].x) * 0.25}
              y1={S[i].y + (S[i + 1].y - S[i].y) * 0.25}
              x2={S[i + 1].x}
              y2={S[i + 1].y}
              stroke="transparent"
              strokeWidth={28}
              strokeLinecap="round"
              {...drag.handlers}
              onPointerDown={(e) => {
                activeRef.current = i;
                setActive(i);
                drag.handlers.onPointerDown(e);
              }}
            />
          ),
        )}
        {active !== null && (
          <line x1={S[active].x} y1={S[active].y} x2={S[active + 1].x} y2={S[active + 1].y} stroke={C.signal} strokeWidth={3} strokeLinecap="round" opacity={0.8} pointerEvents="none" />
        )}
        <Hand x={S[3].x} y={S[3].y} r={5.5} />
      </svg>
    </VizFrame>
  );
}
