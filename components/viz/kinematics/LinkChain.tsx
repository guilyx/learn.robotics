"use client";

import { useRef, useState } from "react";
import {
  FrameAxes,
  HatchDefs,
  Label,
  Readout,
  Segmented,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  useSvgDrag,
  useSvgIds,
} from "@/components/viz/kit";
import { C } from "@/lib/palette";
import { deg, wrapAngle } from "@/lib/sim";
import { DEG, chain } from "./kin";
import { ArmBase, ArmLink, GrabZone, Hand, RevoluteJoint } from "./parts";

/**
 * An arm with 2 to 6 links, all 1.8 m long in total. Each joint angle is measured from the
 * previous link, so a link's direction is the sum of every joint angle before it. Each joint
 * carries its own frame, and the hand's frame is the product of all of them.
 */

const W = 560;
const PX = 118;
const H = 350;
const TOTAL = 1.8;
const X = scaleLinear([-W / 2 / PX, W / 2 / PX], [0, W]);
const Y = scaleLinear([-0.88, H / PX - 0.88], [H, 0]);
const MAX = 6;

export function LinkChain({ links = 3, bend = 30 }: { links?: number; bend?: number }) {
  const [n, setN] = useState(Number(links));
  const [base, setBase] = useState(70 * DEG);
  const [bends, setBends] = useState<number[]>(Array(MAX - 1).fill(Number(bend) * DEG));
  const [frames, setFrames] = useState<"show" | "hide">("show");
  const svg = useRef<SVGSVGElement>(null);
  const ids = useSvgIds();

  const l = TOTAL / n;
  const angles = [base, ...bends.slice(0, n - 1)];
  const { pts, abs } = chain(angles, Array(n).fill(l));
  const hand = pts[n];
  const handAngle = abs[n - 1];
  const S = pts.map((p) => ({ x: X(p.x), y: Y(p.y) }));

  // drag the end of link i to set joint i (measured from the previous link)
  const [active, setActive] = useState<number | null>(null);
  const activeRef = useRef<number | null>(null);
  const drag = useSvgDrag(
    svg,
    (p) => {
      const active = activeRef.current;
      if (active === null) return;
      const from = pts[active];
      const a = Math.atan2(Y.invert(p.y) - from.y, X.invert(p.x) - from.x);
      const prev = active === 0 ? 0 : abs[active - 1];
      const rel = wrapAngle(a - prev);
      if (active === 0) setBase(rel);
      else setBends((b) => b.map((v, i) => (i === active - 1 ? Math.max(-150 * DEG, Math.min(150 * DEG, rel)) : v)));
    },
    () => {
      activeRef.current = null;
      setActive(null);
    },
  );

  const sumText = angles.map((a) => `${Math.round(deg(a))}°`).join(" + ");

  return (
    <VizFrame
      title="A chain of links"
      hint="Drag the end of any link · or bend them all at once"
      readouts={
        <>
          <Readout label="hand x" value={`${hand.x.toFixed(2)} m`} color={C.axisX} />
          <Readout label="hand y" value={`${hand.y.toFixed(2)} m`} color={C.axisY} />
          <Readout label="last link points at" value={`${Math.round(deg(wrapAngle(handAngle)))}°`} color={C.signal} />
        </>
      }
      controls={
        <>
          <Segmented
            label="Number of links"
            options={[2, 3, 4, 5, 6].map((k) => ({ value: k, label: String(k) }))}
            value={n}
            onChange={setN}
          />
          <Slider
            label="Bend every joint after the first by"
            value={Math.round(deg(bends[0]))}
            min={-90}
            max={90}
            step={1}
            onChange={(v) => setBends(Array(MAX - 1).fill(v * DEG))}
            format={(v) => `${v.toFixed(0)}°`}
          />
          <Segmented
            label="Joint frames"
            options={[
              { value: "show", label: "Show" },
              { value: "hide", label: "Hide" },
            ]}
            value={frames}
            onChange={setFrames}
          />
          <div className="flex items-end">
            <VizButton
              onClick={() => {
                setBase(70 * DEG);
                setBends(Array(MAX - 1).fill(Number(bend) * DEG));
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
      caption={
        <span>
          Link directions add up: the last link points at <span className="font-mono text-ink-2">{sumText}</span>
          {n > 1 ? ` = ${Math.round(deg(handAngle))}°` : ""}.
        </span>
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A planar arm made of several links, with a frame at every joint">
        <HatchDefs id={ids.hatch} />
        {[-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2].map((g) => (
          <line key={`v${g}`} x1={X(g)} x2={X(g)} y1={0} y2={H} stroke={C.line} strokeWidth={g % 1 === 0 ? 1 : 0.5} />
        ))}
        {[-0.5, 0, 0.5, 1, 1.5, 2].map((g) => (
          <line key={`h${g}`} y1={Y(g)} y2={Y(g)} x1={0} x2={W} stroke={C.line} strokeWidth={g % 1 === 0 ? 1 : 0.5} />
        ))}
        <ArmBase x={S[0].x} y={S[0].y + 8} hatchId={ids.hatch} />
        {frames === "show" && <FrameAxes x={S[0].x} y={S[0].y} length={36} />}

        {Array.from({ length: n }, (_, i) => (
          <ArmLink key={i} a={S[i]} b={S[i + 1]} width={11} />
        ))}
        {frames === "show" &&
          Array.from({ length: n }, (_, i) => (
            <g key={`f${i}`} opacity={i === n - 1 ? 1 : 0.85}>
              <FrameAxes x={S[i + 1].x} y={S[i + 1].y} theta={abs[i]} length={i === n - 1 ? 34 : 30} width={2} labels={i === n - 1 ? ["x", "y"] : ["", ""]} />
            </g>
          ))}
        {Array.from({ length: n }, (_, i) => (
          <RevoluteJoint key={`j${i}`} x={S[i].x} y={S[i].y} r={i === 0 ? 8 : 7} />
        ))}
        {Array.from({ length: n }, (_, i) => (
          <g
            key={`h${i}`}
            {...drag.handlers}
            onPointerDown={(e) => {
              activeRef.current = i;
              setActive(i);
              drag.handlers.onPointerDown(e);
            }}
          >
            <GrabZone x={S[i + 1].x} y={S[i + 1].y} r={16} />
            {i === n - 1 && <Hand x={S[n].x} y={S[n].y} r={active === i ? 9 : 7.5} />}
          </g>
        ))}
        {frames === "show" && (
          <Label
            x={S[n].x + Math.cos(abs[n - 1] - Math.PI * 0.75) * 46}
            y={S[n].y - Math.sin(abs[n - 1] - Math.PI * 0.75) * 46 + 4}
            color={C.ink3}
            size={11}
          >
            hand frame
          </Label>
        )}
      </svg>
    </VizFrame>
  );
}
