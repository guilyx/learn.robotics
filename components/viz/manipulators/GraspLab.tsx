"use client";

import { useRef, useState } from "react";
import {
  Arrow,
  HatchDefs,
  Label,
  Readout,
  Slider,
  VizButton,
  VizFrame,
  clamp,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C, withAlpha } from "@/lib/palette";
import { G, rnd } from "./arm";

/**
 * A two-finger gripper picks up a hammer by its handle. Drag where it grips, set the friction
 * and the squeeze, then lift. Two things can go wrong: the weight can drag it down out of the
 * fingers (not enough friction), or, gripped far from the centre of mass, the weight twists it
 * round the fingers until it droops. The finger pads resist twisting only a little, because
 * they're small.
 *
 * Model: each pad can supply friction μF, shared between holding its half of the weight and
 * resisting its half of the twist, (f / μF)² + (τ / μF·r)² ≤ 1, with r = 1 cm (an elliptical
 * limit surface, a standard approximation for soft finger pads).
 */

const W = 560;
const H = 310;
const S = 600; // px per metre in the side view
const TY = 276; // table top (world y = 0)
const OX = 64; // hammer's left end in SVG
const HANDLE = { len: 0.3, h: 0.03, m: 0.2 };
const HEAD = { x0: 0.3, x1: 0.36, h: 0.08, m: 0.4 };
const MASS = HANDLE.m + HEAD.m;
const COM = (HANDLE.m * HANDLE.len * 0.5 + HEAD.m * (HEAD.x0 + HEAD.x1) * 0.5) / MASS; // 0.27 m
const R_PAD = 0.01;
const LIFT = 0.22;
const PAD_W = 0.024;

const sx = (x: number) => OX + x * S;
const sy = (y: number) => TY - y * S;

function outcome(gx: number, mu: number, F: number) {
  const wt = MASS * G;
  const d = COM - gx;
  const cap = 2 * mu * F; // total friction for the weight, if nothing else
  if (cap < wt) return { kind: "slides" as const, phi: 0, d };
  const c = (R_PAD / Math.max(1e-6, Math.abs(d))) * Math.sqrt((cap / wt) ** 2 - 1);
  if (c >= 1) return { kind: "holds" as const, phi: 0, d };
  return { kind: "swings" as const, phi: Math.acos(c) * Math.sign(d), d };
}

/** Smallest squeeze that holds the hammer level when gripped at gx. */
const needed = (gx: number, mu: number) => ((MASS * G) / (2 * mu)) * Math.sqrt(1 + ((COM - gx) / R_PAD) ** 2);

export function GraspLab() {
  const [gx, setGx] = useState(0.15);
  const [mu, setMu] = useState(0.5);
  const [F, setF] = useState(15);
  const [u, setU] = useState(0); // lift progress 0..1
  const [lifting, setLifting] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const ids = useSvgIds();

  const reset = () => {
    setU(0);
    setLifting(false);
  };
  const drag = useSvgDrag(svg, (p) => {
    setGx(clamp((p.x - OX) / S, PAD_W / 2 + 0.004, HANDLE.len - PAD_W / 2 - 0.002));
    reset();
  });

  useAnimationFrame(
    (dt) =>
      setU((v) => {
        const n = v + dt / 1.2;
        if (n >= 1) {
          setLifting(false);
          return 1;
        }
        return n;
      }),
    lifting && inView,
  );

  const res = outcome(gx, mu, F);
  const done = u >= 1;
  const e = u * u * (3 - 2 * u); // smooth lift
  const gripY = HANDLE.h / 2 + e * LIFT; // grasp point height (world)
  // object pose: hangs from the grasp point, tilting up to phi but never through the table
  let phi = 0;
  let objLift = 0;
  if (res.kind === "holds") objLift = e * LIFT;
  if (res.kind === "swings") {
    objLift = e * LIFT;
    const far = res.d > 0 ? HEAD.x1 - gx : gx; // distance from grip to the end that drops
    const room = Math.max(0, gripY - 0.002);
    const maxTilt = Math.asin(Math.min(1, room / Math.max(1e-6, far))) * 0.98;
    const wanted = Math.min(Math.abs(res.phi), maxTilt) * clamp(u * 1.6, 0, 1);
    phi = wanted * Math.sign(res.d);
  }

  const gxS = sx(gx);
  const gyS = sy(HANDLE.h / 2 + objLift);
  const pivotS = { x: gxS, y: gyS };
  const rot = (phi * 180) / Math.PI; // clockwise in SVG = heavy side to the right drops
  const fingerTop = sy(gripY + 0.075);
  const fingerBot = sy(gripY - HANDLE.h / 2 - 0.004);

  const wt = MASS * G;
  const need = needed(gx, mu);
  const twist = wt * Math.abs(COM - gx);

  // end view: weight share against the friction cone at each finger
  const EV = { x: 474, y: 130, half: 22 };
  const half = Math.atan(mu);
  const fScale = 2.4; // px per N
  const share = wt / 2;
  const coneL = 52;
  const fingerForce = (side: -1 | 1) => {
    const cx = EV.x + side * EV.half;
    const cy = EV.y;
    // force on the object at this contact: squeeze inwards + friction upwards
    const fx = -side * F;
    const fy = share;
    const len = Math.hypot(fx, fy) || 1;
    const k = Math.min(fScale, 48 / len);
    return { cx, cy, tail: { x: cx - fx * k, y: cy + fy * k } };
  };
  const transOK = 2 * mu * F >= wt;

  return (
    <VizFrame
      title="Pick up a hammer"
      hint="Drag the gripper along the handle · lift"
      readouts={
        <>
          <Readout label="twist from the weight" value={`${twist.toFixed(2)} N·m`} />
          <Readout label="squeeze needed" value={`${need.toFixed(1)} N`} color={need <= F ? C.good : C.b} />
          {done && (
            <Readout
              label={res.kind === "holds" ? "✓" : "✗"}
              value={res.kind === "holds" ? "holds level" : res.kind === "slides" ? "slides out" : `swings round ${Math.abs((phi * 180) / Math.PI).toFixed(0)}°`}
              color={res.kind === "holds" ? C.good : C.bad}
              big
            />
          )}
        </>
      }
      controls={
        <>
          <Slider label="Squeeze, each finger" value={F} min={0} max={60} step={1} onChange={(v) => { setF(v); reset(); }} format={(v) => `${v.toFixed(0)} N`} />
          <Slider label="Friction coefficient μ" value={mu} min={0.2} max={1} step={0.05} onChange={(v) => { setMu(v); reset(); }} format={(v) => v.toFixed(2)} color={C.a} />
          <div className="flex items-end gap-2">
            <VizButton
              variant="primary"
              disabled={lifting}
              onClick={() => {
                if (reduced) {
                  setU(1);
                  return;
                }
                setU(0);
                setLifting(true);
              }}
            >
              Lift
            </VizButton>
            <VizButton onClick={reset}>Put down</VizButton>
          </div>
        </>
      }
      caption={`The hammer weighs ${MASS.toFixed(1)} kg: a ${HANDLE.m} kg handle and a ${HEAD.m} kg head. The gripper's pads squeeze into the page from both sides.`}
    >
      <div ref={ref}>
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A gripper lifting a hammer by its handle, with friction cones in an end view">
          <HatchDefs id={ids.hatch} />
          {/* table */}
          <rect x={14} y={TY} width={366} height={12} fill={`url(#${ids.hatch})`} />
          <line x1={14} x2={380} y1={TY} y2={TY} stroke={C.ink2} strokeWidth={1.5} />
          <Label x={22} y={22} anchor="start" color={C.ink3} size={12}>
            side view
          </Label>

          {/* the hammer */}
          <g transform={`rotate(${rot.toFixed(2)} ${rnd(pivotS.x)} ${rnd(pivotS.y)}) translate(0 ${rnd(-objLift * S)})`}>
            <rect x={sx(0)} y={sy(HANDLE.h)} width={HANDLE.len * S} height={HANDLE.h * S} rx={4} fill={C.surface3} stroke={C.ink} strokeWidth={2} />
            <rect x={sx(HEAD.x0)} y={sy(HEAD.h)} width={(HEAD.x1 - HEAD.x0) * S} height={HEAD.h * S} rx={3} fill={C.surface3} stroke={C.ink} strokeWidth={2} />
            {/* centre of mass */}
            <g>
              <circle cx={rnd(sx(COM))} cy={rnd(sy(HANDLE.h / 2))} r={7} fill={C.surface} stroke={C.ink} strokeWidth={1.6} />
              <path d={`M${rnd(sx(COM))} ${rnd(sy(HANDLE.h / 2))} l7 0 a7 7 0 0 0 -7 -7 Z M${rnd(sx(COM))} ${rnd(sy(HANDLE.h / 2))} l-7 0 a7 7 0 0 0 7 7 Z`} fill={C.ink} />
            </g>
          </g>
          {/* weight arrow, always straight down from the centre of mass (once it's off the table) */}
          {u > 0 && (() => {
            const cx0 = sx(COM);
            const cy0 = sy(HANDLE.h / 2 + objLift);
            const dx = cx0 - pivotS.x;
            const dy = cy0 - pivotS.y;
            const c = Math.cos(phi);
            const s = Math.sin(phi);
            const px = pivotS.x + dx * c - dy * s;
            const py = pivotS.y + dx * s + dy * c;
            return (
              <g>
                <Arrow from={{ x: px, y: py + 8 }} to={{ x: px, y: py + 46 }} color={C.ink3} width={2} head={8} />
                <Label x={px - 8} y={py + 40} anchor="end" color={C.ink3} size={11} mono>
                  {`${wt.toFixed(1)} N`}
                </Label>
              </g>
            );
          })()}
          {u === 0 && (
            <Label x={sx(COM)} y={sy(HEAD.h) - 10} color={C.ink2} size={11}>
              centre of mass
            </Label>
          )}

          {/* the gripper: wrist from above, the near finger pad over the handle */}
          <g {...drag.handlers}>
            <rect x={rnd(gxS - 22)} y={rnd(fingerTop - 30)} width={44} height={rnd(fingerBot - fingerTop + 34)} fill="transparent" />
            <line x1={rnd(gxS)} y1={0} x2={rnd(gxS)} y2={rnd(fingerTop - 12)} stroke={C.ink} strokeWidth={8} strokeLinecap="round" />
            <line x1={rnd(gxS)} y1={0} x2={rnd(gxS)} y2={rnd(fingerTop - 12)} stroke={C.surface2} strokeWidth={3.6} strokeLinecap="round" />
            <rect x={rnd(gxS - 16)} y={rnd(fingerTop - 12)} width={32} height={12} rx={3} fill={C.surface} stroke={C.ink} strokeWidth={2} />
            <rect
              x={rnd(gxS - (PAD_W * S) / 2)}
              y={rnd(fingerTop)}
              width={rnd(PAD_W * S)}
              height={rnd(fingerBot - fingerTop)}
              rx={4}
              fill={withAlpha(C.signal, 0.16)}
              stroke={C.signal}
              strokeWidth={2.2}
            />
          </g>
          {u === 0 && (
            <Label x={rnd(gxS)} y={rnd(fingerTop) - 50} color={C.signal} weight={600} size={12}>
              drag me
            </Label>
          )}

          {/* end view */}
          <line x1={394} x2={394} y1={14} y2={H - 14} stroke={C.line} />
          <Label x={EV.x} y={22} color={C.ink3} size={12}>
            end view: the weight
          </Label>
          {([-1, 1] as const).map((side) => {
            const ff = fingerForce(side);
            const ax = side; // the cone opens outwards, towards the finger
            const p1 = { x: ff.cx + ax * Math.cos(half) * coneL, y: ff.cy - Math.sin(half) * coneL };
            const p2 = { x: ff.cx + ax * Math.cos(half) * coneL, y: ff.cy + Math.sin(half) * coneL };
            return (
              <g key={side}>
                <path d={`M${rnd(ff.cx)} ${rnd(ff.cy)} L${rnd(p1.x)} ${rnd(p1.y)} L${rnd(p2.x)} ${rnd(p2.y)} Z`} fill={withAlpha(C.a, 0.12)} />
                <line x1={rnd(ff.cx)} y1={rnd(ff.cy)} x2={rnd(p1.x)} y2={rnd(p1.y)} stroke={C.a} strokeWidth={1.6} />
                <line x1={rnd(ff.cx)} y1={rnd(ff.cy)} x2={rnd(p2.x)} y2={rnd(p2.y)} stroke={C.a} strokeWidth={1.6} />
                {/* finger */}
                <rect
                  x={side < 0 ? ff.cx - 14 : ff.cx}
                  y={ff.cy - 22}
                  width={14}
                  height={44}
                  rx={4}
                  fill={withAlpha(C.signal, 0.16)}
                  stroke={C.signal}
                  strokeWidth={2}
                />
                {F > 0.5 && <Arrow from={ff.tail} to={{ x: ff.cx, y: ff.cy }} color={transOK ? C.signal : C.b} width={2.6} head={9} />}
              </g>
            );
          })}
          <rect x={EV.x - EV.half} y={EV.y - EV.half} width={EV.half * 2} height={EV.half * 2} rx={3} fill={C.surface3} stroke={C.ink} strokeWidth={2} />
          <Label x={EV.x} y={EV.y + 64} color={C.a} weight={600} size={11}>
            friction cones
          </Label>
          <Label x={EV.x} y={EV.y + 86} color={C.ink2} size={11}>
            each finger carries
          </Label>
          <Label x={EV.x} y={EV.y + 101} color={C.ink2} size={11} mono>
            {`${share.toFixed(1)} N of weight`}
          </Label>
          <Label x={EV.x} y={EV.y + 116} color={C.ink2} size={11}>
            and half the twist
          </Label>
        </svg>
      </div>
    </VizFrame>
  );
}
