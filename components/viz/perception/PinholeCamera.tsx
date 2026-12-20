"use client";

import { useRef, useState } from "react";
import { Arrow, Label, Readout, Slider, VizFrame, clamp, scaleLinear, useSvgDrag } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { fov } from "./vision";

/**
 * A pinhole camera seen from the side. Drag points A and B; each sends a ray through the
 * pinhole and lands on one row of the image. The image plane is drawn in front of the pinhole
 * (and enlarged), with the image column itself on the right, in pixels.
 * mode="ray" pins B to A's ray: two depths, one pixel. zoom shows the focal-length slider.
 */

const W = 560;
const PX = 62; // pixels per metre, same on both axes
const Z0 = -0.55;
const Z1 = 6.0;
const UP = 1.6;
const TOP = 18;
const SX = scaleLinear([Z0, Z1], [16, 16 + (Z1 - Z0) * PX]);
const SY = scaleLinear([-UP, UP], [TOP + 2 * UP * PX, TOP]);
const H = TOP + 2 * UP * PX + 30;
const ROWS = 480; // image height in pixels
const CY = ROWS / 2;
const HALF = 0.3; // half-height of the drawn image plane, in drawing metres
const IMG = { x: 482, w: 44, y0: SY(UP), y1: SY(-UP) };
const ROW = scaleLinear([0, ROWS], [IMG.y0, IMG.y1]);
const ZMAX = 5.4;

type P = { z: number; up: number };

export function PinholeCamera({
  mode = "free",
  zoom = false,
  initialF = 400,
}: {
  mode?: "free" | "ray";
  zoom?: boolean | string;
  initialF?: number;
}) {
  const onRay = mode === "ray";
  const showZoom = zoom === true || zoom === "true";
  const [f, setF] = useState(Number(initialF));
  const [a, setA] = useState<P>({ z: 2, up: 0.5 });
  const [bFree, setB] = useState<P>({ z: onRay ? 3.3 : 4, up: -0.6 });
  const svg = useRef<SVGSVGElement>(null);

  const slope = a.up / a.z;
  const zLimit = Math.abs(slope) > 1e-6 ? Math.min(ZMAX, 1.45 / Math.abs(slope)) : ZMAX;
  const b: P = onRay ? { z: Math.min(bFree.z, zLimit), up: slope * Math.min(bFree.z, zLimit) } : bFree;
  const fit = (p: { x: number; y: number }): P => ({
    z: clamp(SX.invert(p.x), 1.2, ZMAX),
    up: clamp(SY.invert(p.y), -1.45, 1.45),
  });
  const dragA = useSvgDrag(svg, (p) => setA(fit(p)));
  const dragB = useSvgDrag(svg, (p) => {
    const q = fit(p);
    setB(onRay ? { z: clamp(q.z, 1.2, zLimit), up: 0 } : q);
  });

  const halfFov = fov(ROWS, f) / 2;
  const planeZ = HALF / Math.tan(halfFov); // where the drawn plane sits so its edges match the field of view
  const row = (p: P) => CY - (f * p.up) / p.z;
  const inView = (p: P) => {
    const v = row(p);
    return v >= 0 && v <= ROWS;
  };
  const sceneEnd = 5.75;
  const wedgeUp = Math.min(UP, sceneEnd * Math.tan(halfFov));
  const wedgeZ = wedgeUp / Math.tan(halfFov);

  const pts: { key: string; p: P; drag: ReturnType<typeof useSvgDrag> }[] = [
    { key: "A", p: a, drag: dragA },
    { key: "B", p: b, drag: dragB },
  ];
  const vA = row(a);
  const vB = row(b);
  const same = inView(a) && inView(b) && Math.abs(vA - vB) < 0.5;
  const fmtRow = (p: P) => (inView(p) ? `row ${Math.round(row(p))}` : "off the image");
  const rayEndZ = Math.abs(slope) > 1e-6 ? Math.min(sceneEnd, UP / Math.abs(slope)) : sceneEnd;

  return (
    <VizFrame
      title={showZoom ? "Focal length and field of view" : onRay ? "Same ray, same pixel" : "A pinhole camera, from the side"}
      hint={onRay ? "Drag A, then slide B along A's ray" : "Drag the points"}
      readouts={
        <>
          <Readout label="A lands on" value={fmtRow(a)} color={C.a} />
          <Readout label="B lands on" value={fmtRow(b)} color={C.a} />
          {onRay && <Readout label="A and B" value={same ? "same pixel" : "different pixels"} color={same ? C.good : C.ink3} />}
          {showZoom && (
            <Readout label="field of view, top to bottom" value={`${((2 * halfFov * 180) / Math.PI).toFixed(0)}°`} color={C.signal} big />
          )}
        </>
      }
      controls={
        showZoom ? (
          <Slider label="Focal length f" value={f} min={150} max={900} step={10} onChange={setF} format={(v) => `${v.toFixed(0)} px`} />
        ) : undefined
      }
      caption={
        onRay
          ? "Every point on one ray through the pinhole lands on the same row. The image alone can't tell near from far."
          : "The image is 480 pixels tall. Rows count down from the top, so a point above the centre line lands on a small row number. The image plane is drawn enlarged."
      }
    >
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Side view of a pinhole camera projecting two points onto its image">
        {/* field of view */}
        <path
          d={`M${SX(0)} ${SY(0)} L${SX(wedgeZ)} ${SY(wedgeUp)} L${SX(sceneEnd)} ${SY(wedgeUp)} L${SX(sceneEnd)} ${SY(-wedgeUp)} L${SX(wedgeZ)} ${SY(-wedgeUp)} Z`}
          fill={mix(C.ink3, 0.07)}
        />
        <line x1={SX(0)} y1={SY(0)} x2={SX(wedgeZ)} y2={SY(wedgeUp)} stroke={C.ink3} strokeDasharray="4 4" />
        <line x1={SX(0)} y1={SY(0)} x2={SX(wedgeZ)} y2={SY(-wedgeUp)} stroke={C.ink3} strokeDasharray="4 4" />
        {/* optical axis */}
        <line x1={SX(0)} y1={SY(0)} x2={SX(sceneEnd)} y2={SY(0)} stroke={C.lineStrong} strokeDasharray="2 5" />

        {/* distance ticks */}
        {[1, 2, 3, 4, 5].map((z) => (
          <g key={z}>
            <line x1={SX(z)} x2={SX(z)} y1={SY(-UP)} y2={SY(-UP) + 5} stroke={C.lineStrong} />
            <text x={SX(z)} y={SY(-UP) + 18} textAnchor="middle" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              {z} m
            </text>
          </g>
        ))}

        {/* A's ray across the whole scene, in ray mode */}
        {onRay && (
          <line
            x1={SX(0)}
            y1={SY(0)}
            x2={SX(rayEndZ)}
            y2={SY(slope * rayEndZ)}
            stroke={mix(C.a, 0.25)}
            strokeWidth={9}
            strokeLinecap="round"
          />
        )}

        {/* rays */}
        {pts.map(({ key, p }) => (
          <line
            key={`ray${key}`}
            x1={SX(p.z)}
            y1={SY(p.up)}
            x2={SX(0)}
            y2={SY(0)}
            stroke={inView(p) ? C.a : C.ink3}
            strokeWidth={1.6}
            strokeDasharray={inView(p) ? undefined : "3 4"}
          />
        ))}

        {/* the image plane, in front of the pinhole */}
        <line x1={SX(planeZ)} y1={SY(HALF)} x2={IMG.x} y2={IMG.y0} stroke={C.lineStrong} strokeDasharray="2 4" />
        <line x1={SX(planeZ)} y1={SY(-HALF)} x2={IMG.x} y2={IMG.y1} stroke={C.lineStrong} strokeDasharray="2 4" />
        <line x1={SX(planeZ)} x2={SX(planeZ)} y1={SY(HALF)} y2={SY(-HALF)} stroke={C.ink} strokeWidth={3} strokeLinecap="round" />
        {pts.map(({ key, p }) =>
          inView(p) ? (
            <circle key={`hit${key}`} cx={SX(planeZ)} cy={SY(planeZ * (p.up / p.z))} r={3.4} fill={C.a} stroke={C.surface} strokeWidth={1} />
          ) : null,
        )}
        <Label x={SX(planeZ) - 4} y={SY(HALF) - 8} anchor="start" color={C.ink2} size={11}>
          image plane
        </Label>
        <line x1={SX(0)} x2={SX(planeZ)} y1={SY(-HALF) + 6} y2={SY(-HALF) + 6} stroke={C.signal} strokeWidth={1.6} />
        <line x1={SX(planeZ)} x2={SX(planeZ)} y1={SY(-HALF) + 2} y2={SY(-HALF) + 10} stroke={C.signal} strokeWidth={1.6} />
        <Label x={(SX(planeZ) + SX(0)) / 2 + 2} y={SY(-HALF) + 22} color={C.signal} size={12} weight={700}>
          f
        </Label>

        {/* camera body, pinhole and camera frame (z forward, y down) */}
        <rect x={SX(-0.45)} y={SY(0.22)} width={SX(0) - SX(-0.45)} height={SY(-0.22) - SY(0.22)} rx={4} fill={C.surface2} stroke={C.ink} strokeWidth={1.8} />
        <circle cx={SX(0)} cy={SY(0)} r={3.4} fill={C.ink} />
        {/* the camera frame, drawn beside the camera: z forward, y down (x points out of the screen) */}
        <Arrow from={{ x: SX(-0.42), y: SY(-1.0) }} to={{ x: SX(-0.42) + 30, y: SY(-1.0) }} color={C.axisZ} width={2} head={6} />
        <Arrow from={{ x: SX(-0.42), y: SY(-1.0) }} to={{ x: SX(-0.42), y: SY(-1.0) + 30 }} color={C.axisY} width={2} head={6} />
        <circle cx={SX(-0.42)} cy={SY(-1.0)} r={2.6} fill={C.ink} />
        <Label x={SX(-0.42) + 37} y={SY(-1.0) + 4} anchor="start" color={C.axisZ} size={11} weight={700} mono>
          z
        </Label>
        <Label x={SX(-0.42) + 9} y={SY(-1.0) + 34} anchor="start" color={C.axisY} size={11} weight={700} mono>
          y
        </Label>
        <Label x={SX(-0.42) - 4} y={SY(-1.0) - 10} anchor="start" color={C.ink3} size={11}>
          camera frame
        </Label>

        {/* the points */}
        {pts.map(({ key, p, drag }) => (
          <g key={`pt${key}`} {...drag.handlers}>
            <circle cx={SX(p.z)} cy={SY(p.up)} r={18} fill="transparent" />
            <circle cx={SX(p.z)} cy={SY(p.up)} r={drag.dragging ? 9 : 7.5} fill={C.a} stroke={C.surface} strokeWidth={2} />
            <Label x={SX(p.z) + 12} y={SY(p.up) - 9} anchor="start" color={C.a} weight={700} size={13}>
              {key}
            </Label>
          </g>
        ))}

        {/* the image column, in pixels */}
        <rect x={IMG.x} y={IMG.y0} width={IMG.w} height={IMG.y1 - IMG.y0} fill={C.surface2} stroke={C.lineStrong} />
        {[0, 240, 480].map((v) => (
          <g key={v}>
            <line x1={IMG.x + IMG.w} x2={IMG.x + IMG.w + 4} y1={ROW(v)} y2={ROW(v)} stroke={C.lineStrong} />
            <text x={IMG.x + IMG.w + 7} y={ROW(v) + 4} textAnchor="start" fontSize={11} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
              {v}
            </text>
          </g>
        ))}
        <text x={IMG.x + IMG.w / 2} y={IMG.y1 + 18} textAnchor="middle" fontSize={11} fill={C.ink2}>
          image
        </text>
        {pts.map(({ key, p }) =>
          inView(p) ? (
            <g key={`img${key}`}>
              <line x1={IMG.x} x2={IMG.x + IMG.w} y1={ROW(row(p))} y2={ROW(row(p))} stroke={C.a} strokeWidth={2} />
              <circle cx={IMG.x + IMG.w / 2} cy={ROW(row(p))} r={4.5} fill={C.a} stroke={C.surface} strokeWidth={1.5} />
            </g>
          ) : null,
        )}
        {same ? (
          <Label x={IMG.x + 4} y={ROW(vA) - 7} anchor="start" color={C.a} weight={700} size={12}>
            A, B
          </Label>
        ) : (
          pts
            .filter(({ p }) => inView(p))
            .map(({ key, p }) => (
              <Label key={`l${key}`} x={IMG.x + 4} y={ROW(row(p)) - 7} anchor="start" color={C.a} weight={700} size={12}>
                {key}
              </Label>
            ))
        )}
      </svg>
    </VizFrame>
  );
}
