"use client";

import { useState } from "react";
import { Label, Readout, Segmented, Slider, VizFrame } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { SCENE_DETS, SCENE_TRUTH, nms, scoreDetections, type Det } from "./vision";

/**
 * A camera image (drawn) and everything a detector proposed for it: boxes, labels and scores.
 * The threshold hides weak boxes; non-maximum suppression (NMS) removes boxes that overlap
 * a more confident box of the same class. Readouts compare what's left with what's really there.
 */

const W = 560;
const H = 320;

function Scene() {
  const fill = mix(C.ink3, 0.28);
  const s = { stroke: C.ink2, strokeWidth: 1.6, strokeLinejoin: "round" as const };
  return (
    <g>
      {/* wall and floor */}
      <rect x={0} y={0} width={W} height={204} fill={C.surface2} />
      <rect x={0} y={204} width={W} height={H - 204} fill={C.surface3} />
      <line x1={0} x2={W} y1={204} y2={204} stroke={C.ink3} strokeWidth={1.5} />
      {/* a poster of a person on the wall */}
      <rect x={46} y={42} width={60} height={88} fill={C.surface} {...s} />
      <circle cx={76} cy={66} r={10} fill={fill} stroke={C.ink3} strokeWidth={1.4} />
      <path d="M62 120 L64 86 Q76 78 88 86 L90 120 Z" fill={fill} stroke={C.ink3} strokeWidth={1.4} />
      {/* a person */}
      <circle cx={179} cy={93} r={15} fill={fill} {...s} />
      <path d="M160 200 L162 124 Q179 110 196 124 L198 200 Z" fill={fill} {...s} />
      <path d="M162 128 L150 180 M196 128 L208 180" fill="none" {...s} strokeWidth={5} strokeLinecap="round" />
      <path d="M170 198 L168 284 M188 198 L190 284" fill="none" {...s} strokeWidth={7} strokeLinecap="round" />
      {/* a chair */}
      <rect x={252} y={142} width={11} height={88} rx={3} fill={fill} {...s} />
      <rect x={252} y={222} width={70} height={11} rx={3} fill={fill} {...s} />
      <path d="M258 233 L256 290 M316 233 L320 290 M272 233 L274 278 M304 233 L302 278" fill="none" {...s} strokeWidth={4} strokeLinecap="round" />
      {/* a plant */}
      <ellipse cx={370} cy={214} rx={14} ry={36} transform="rotate(-24 370 214)" fill={fill} {...s} />
      <ellipse cx={392} cy={210} rx={13} ry={36} transform="rotate(22 392 210)" fill={fill} {...s} />
      <ellipse cx={381} cy={198} rx={11} ry={30} fill={fill} {...s} />
      <path d="M362 250 L400 250 L394 290 L368 290 Z" fill={C.surface} {...s} />
      {/* a cardboard box */}
      <rect x={430} y={212} width={98} height={84} fill={fill} {...s} />
      <path d="M430 212 L444 198 L542 198 L528 212 M528 212 L528 296 M542 198 L542 282 L528 296" fill={mix(C.ink3, 0.18)} {...s} />
      <line x1={479} x2={479} y1={212} y2={240} stroke={C.ink2} strokeWidth={4} />
    </g>
  );
}

const TAG_H = 17;
const tagWidth = (text: string) => text.length * 6.9 + 10;

/** Place each tag above its box's corner, sliding it down into the box if a stronger tag is already there. */
function placeTags(dets: Det[]) {
  const placed: { x: number; y: number; w: number; d: Det; text: string }[] = [];
  for (const d of [...dets].sort((a, b) => b.score - a.score)) {
    const text = `${d.label} ${d.score.toFixed(2)}`;
    const w = tagWidth(text);
    const x = Math.min(d.x0, W - w);
    let y = d.y0 < TAG_H + 1 ? d.y0 : d.y0 - TAG_H;
    const hits = (yy: number) => placed.some((p) => x < p.x + p.w && p.x < x + w && yy < p.y + TAG_H && p.y < yy + TAG_H);
    while (hits(y) && y < d.y1 - TAG_H) y += TAG_H + 1;
    placed.push({ x, y, w, d, text });
  }
  return placed;
}

export function DetectorScene({
  initialThreshold = 0.5,
  nms: nmsProp = "on",
  showNms = true,
}: {
  initialThreshold?: number;
  nms?: "on" | "off";
  showNms?: boolean | string;
}) {
  const [t, setT] = useState(Number(initialThreshold));
  const [useNms, setUseNms] = useState<"on" | "off">(nmsProp === "off" ? "off" : "on");
  const nmsToggle = showNms === true || showNms === "true";

  const above = SCENE_DETS.filter((d) => d.score >= t - 1e-9);
  const keptIdx = useNms === "on" ? new Set(nms(above).map((k) => above[k])) : new Set(above);
  const kept = above.filter((d) => keptIdx.has(d));
  const suppressed = above.filter((d) => !keptIdx.has(d));
  const below = SCENE_DETS.filter((d) => d.score < t - 1e-9);
  const score = scoreDetections(kept);

  return (
    <VizFrame
      title="What the detector reports"
      hint={nmsToggle ? "Move the threshold · switch NMS" : "Move the threshold"}
      readouts={
        <>
          <Readout label="objects found" value={`${score.found} of ${SCENE_TRUTH.length}`} color={score.found === SCENE_TRUTH.length ? C.good : C.ink} big />
          <Readout label="false alarms" value={score.falseAlarms} color={score.falseAlarms ? C.b : C.good} />
          <Readout label="duplicate boxes" value={score.duplicates} color={score.duplicates ? C.b : C.good} />
        </>
      }
      controls={
        <>
          <Slider label="Confidence threshold" value={t} min={0.2} max={0.95} step={0.05} onChange={setT} format={(v) => v.toFixed(2)} />
          {nmsToggle && (
            <Segmented
              label="Non-maximum suppression"
              options={[
                { value: "off", label: "Off" },
                { value: "on", label: "On" },
              ]}
              value={useNms}
              onChange={setUseNms}
            />
          )}
        </>
      }
      caption={
        nmsToggle
          ? "Blue boxes are what the robot gets. Dotted boxes are below the threshold. Crimson dashed boxes were removed by NMS. The scene really holds one person, one chair, one plant and one box."
          : "Blue boxes are what the robot gets; dotted ones are below the threshold. The scene really holds one person, one chair, one plant and one box."
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A drawn room with a person, a chair, a plant and a box, and detector boxes over them">
        <Scene />
        {below.map((d, i) => (
          <rect key={`b${i}`} x={d.x0} y={d.y0} width={d.x1 - d.x0} height={d.y1 - d.y0} fill="none" stroke={C.ink3} strokeWidth={1.2} strokeDasharray="1.5 4" />
        ))}
        {nmsToggle &&
          suppressed.map((d, i) => (
            <rect key={`s${i}`} x={d.x0} y={d.y0} width={d.x1 - d.x0} height={d.y1 - d.y0} fill="none" stroke={C.b} strokeWidth={1.5} strokeDasharray="5 4" />
          ))}
        {kept.map((d, i) => (
          <rect key={`k${i}`} x={d.x0} y={d.y0} width={d.x1 - d.x0} height={d.y1 - d.y0} fill="none" stroke={C.a} strokeWidth={2.4} />
        ))}
        {placeTags(kept).map((t, i) => (
          <g key={`t${i}`}>
            <rect x={t.x} y={t.y} width={t.w} height={TAG_H} rx={3} fill={C.a} />
            <text x={t.x + 5} y={t.y + 12.5} fontSize={11.5} fontWeight={600} fill={C.surface} fontFamily="var(--font-geist-mono), monospace">
              {t.text}
            </text>
          </g>
        ))}
        {kept.length === 0 && (
          <Label x={W / 2} y={30} color={C.ink2} size={13} weight={600}>
            nothing is that sure
          </Label>
        )}
      </svg>
    </VizFrame>
  );
}
