"use client";

import { useState } from "react";
import { Arrow, Label, Segmented, VizFrame } from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * Cascaded control drawn as boxes: an outer loop that sets the target for a faster inner loop.
 * Pick an example and a loop to highlight.
 */

const W = 560;
const H = 240;
const Y0 = 78; // main row
const YI = 158; // inner feedback row
const YO = 222; // outer feedback row

const EXAMPLES = {
  wheel: {
    outer: "position",
    outerRate: "20 Hz",
    mid: "target speed",
    inner: "speed",
    innerRate: "1000 Hz",
    cmd: "current",
    plant: "motor, wheels",
    innerFb: "wheel speed (encoder)",
    outerFb: "position",
  },
  drone: {
    outer: "position",
    outerRate: "50 Hz",
    mid: "target tilt",
    inner: "attitude",
    innerRate: "500 Hz",
    cmd: "rotor speeds",
    plant: "rotors, body",
    innerFb: "tilt (gyro)",
    outerFb: "position",
  },
} as const;

function Box({
  x,
  w,
  title,
  sub,
  color,
  faded,
}: {
  x: number;
  w: number;
  title: string;
  sub: string;
  color: string;
  faded: boolean;
}) {
  return (
    <g opacity={faded ? 0.35 : 1}>
      <rect
        x={x}
        y={Y0 - 26}
        width={w}
        height={52}
        rx={12}
        fill={C.surface2}
        stroke={color}
        strokeWidth={faded ? 1.4 : 2.2}
      />
      <text
        x={x + w / 2}
        y={Y0 - 3}
        textAnchor="middle"
        fontSize={13}
        fontWeight={600}
        fill={color}
      >
        {title}
      </text>
      <text
        x={x + w / 2}
        y={Y0 + 15}
        textAnchor="middle"
        fontSize={11.5}
        fill={C.ink3}
      >
        {sub}
      </text>
    </g>
  );
}

function Sum({ x, faded }: { x: number; faded: boolean }) {
  return (
    <g opacity={faded ? 0.35 : 1}>
      <circle
        cx={x}
        cy={Y0}
        r={11}
        fill={C.surface}
        stroke={C.ink2}
        strokeWidth={1.6}
      />
      <path
        d={`M${x - 6} ${Y0 - 6} L${x + 6} ${Y0 + 6} M${x + 6} ${Y0 - 6} L${x - 6} ${Y0 + 6}`}
        stroke={C.ink3}
        strokeWidth={1.2}
      />
    </g>
  );
}

export function CascadeDiagram() {
  const [ex, setEx] = useState<keyof typeof EXAMPLES>("wheel");
  const [focus, setFocus] = useState<"outer" | "inner">("inner");
  const e = EXAMPLES[ex];
  const fo = focus !== "outer";
  const fi = focus !== "inner";
  const op = (faded: boolean) => (faded ? 0.35 : 1);

  return (
    <VizFrame
      title="A loop inside a loop"
      hint="Pick a loop"
      controls={
        <>
          <Segmented
            label="Robot"
            options={[
              { value: "wheel" as const, label: "Wheeled robot" },
              { value: "drone" as const, label: "Drone" },
            ]}
            value={ex}
            onChange={setEx}
          />
          <Segmented
            label="Highlight"
            options={[
              { value: "inner" as const, label: "Inner loop" },
              { value: "outer" as const, label: "Outer loop" },
            ]}
            value={focus}
            onChange={setFocus}
          />
        </>
      }
      caption={
        focus === "inner"
          ? `The inner loop runs fast (${e.innerRate}). It makes the ${e.inner} follow its target, fixing small disturbances before the outer loop even notices.`
          : `The outer loop runs slower (${e.outerRate}). It doesn't command the motors; it asks the inner loop for a ${e.mid.replace("target ", "")}, and trusts it to deliver.`
      }
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label="Cascaded control: an outer position loop feeding a faster inner loop"
      >
        {/* target in */}
        <g opacity={op(fo)}>
          <Label x={30} y={Y0 - 16} color={C.a} weight={600} size={12}>
            target
          </Label>
          <Arrow from={{ x: 8, y: Y0 }} to={{ x: 47, y: Y0 }} color={C.a} />
        </g>
        <Sum x={58} faded={fo} />
        <g opacity={op(fo)}>
          <Arrow from={{ x: 69, y: Y0 }} to={{ x: 90, y: Y0 }} color={C.b} />
        </g>
        <Box
          x={90}
          w={98}
          title={e.outer}
          sub={`outer, ${e.outerRate}`}
          color={C.violet}
          faded={fo}
        />

        {/* target for the inner loop */}
        <g opacity={op(fo && fi)}>
          <Arrow from={{ x: 188, y: Y0 }} to={{ x: 239, y: Y0 }} color={C.a} />
        </g>
        <Label x={213} y={Y0 - 34} color={C.a} weight={600} size={11.5}>
          {e.mid}
        </Label>
        <Sum x={250} faded={fi} />
        <g opacity={op(fi)}>
          <Arrow from={{ x: 261, y: Y0 }} to={{ x: 282, y: Y0 }} color={C.b} />
        </g>
        <Box
          x={282}
          w={98}
          title={e.inner}
          sub={`inner, ${e.innerRate}`}
          color={C.violet}
          faded={fi}
        />

        {/* command to the robot */}
        <g opacity={op(fi)}>
          <Arrow
            from={{ x: 380, y: Y0 }}
            to={{ x: 420, y: Y0 }}
            color={C.signal}
            width={2.4}
          />
        </g>
        <Label x={400} y={Y0 - 34} color={C.signal} weight={600} size={11.5}>
          {e.cmd}
        </Label>
        <g>
          <rect
            x={420}
            y={Y0 - 26}
            width={112}
            height={52}
            rx={12}
            fill={C.surface}
            stroke={C.ink}
            strokeWidth={2}
          />
          <text
            x={476}
            y={Y0 - 3}
            textAnchor="middle"
            fontSize={13}
            fontWeight={600}
            fill={C.ink}
          >
            robot
          </text>
          <text
            x={476}
            y={Y0 + 15}
            textAnchor="middle"
            fontSize={11.5}
            fill={C.ink3}
          >
            {e.plant}
          </text>
        </g>

        {/* inner feedback */}
        <g opacity={op(fi)}>
          <path
            d={`M476 ${Y0 + 26} L476 ${YI} L250 ${YI}`}
            fill="none"
            stroke={C.a}
            strokeWidth={focus === "inner" ? 2.4 : 1.6}
          />
          <Arrow
            from={{ x: 250, y: YI }}
            to={{ x: 250, y: Y0 + 12 }}
            color={C.a}
            width={focus === "inner" ? 2.4 : 1.6}
          />
          <Label x={363} y={YI - 8} color={C.a} size={11.5} weight={600}>
            {e.innerFb}
          </Label>
        </g>

        {/* outer feedback */}
        <g opacity={op(fo)}>
          <path
            d={`M532 ${Y0} L548 ${Y0} L548 ${YO} L58 ${YO}`}
            fill="none"
            stroke={C.a}
            strokeWidth={focus === "outer" ? 2.4 : 1.6}
          />
          <Arrow
            from={{ x: 58, y: YO }}
            to={{ x: 58, y: Y0 + 12 }}
            color={C.a}
            width={focus === "outer" ? 2.4 : 1.6}
          />
          <Label x={300} y={YO - 8} color={C.a} size={11.5} weight={600}>
            {e.outerFb}
          </Label>
        </g>

        {/* the inner loop, seen from outside */}
        {focus === "outer" && (
          <g>
            <rect
              x={236}
              y={Y0 - 44}
              width={306}
              height={YI - Y0 + 58}
              rx={16}
              fill="none"
              stroke={C.ink3}
              strokeDasharray="5 5"
            />
            <Label x={389} y={YI + 30} color={C.ink3} size={11.5}>
              to the outer loop, all this is one obedient “actuator”
            </Label>
          </g>
        )}
      </svg>
    </VizFrame>
  );
}
