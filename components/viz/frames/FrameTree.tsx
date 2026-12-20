"use client";

import { Fragment, useState } from "react";
import { Legend, VizFrame } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";

/**
 * A robot's frames as a tree, like ROS tf. Each edge stores one transform, parent ← child.
 * Pick the frame a point is in and the frame you want it in: the path between them, up to the
 * shared ancestor and back down, says which transforms to multiply and which to invert.
 */

const W = 560;
const H = 312;
const BW = 108;
const BH = 32;

type Node = { id: string; x: number; y: number; parent?: string; moving?: string };

const NODES: Node[] = [
  { id: "map", x: 280, y: 30 },
  { id: "odom", x: 280, y: 96, parent: "map", moving: "localization" },
  { id: "base_link", x: 280, y: 162, parent: "odom", moving: "wheel odometry" },
  { id: "laser", x: 96, y: 228, parent: "base_link" },
  { id: "camera", x: 280, y: 228, parent: "base_link" },
  { id: "arm_base", x: 464, y: 228, parent: "base_link" },
  { id: "gripper", x: 464, y: 288, parent: "arm_base", moving: "arm joints" },
];
const BY_ID = Object.fromEntries(NODES.map((n) => [n.id, n])) as Record<string, Node>;

function chainUp(id: string) {
  const out = [id];
  while (BY_ID[out[out.length - 1]].parent) out.push(BY_ID[out[out.length - 1]].parent!);
  return out;
}

/** Factors of T_to_from, left to right, and the edges (by child id) on the path. */
function route(from: string, to: string) {
  const a = chainUp(from);
  const b = chainUp(to);
  const lca = a.find((n) => b.includes(n))!;
  const up: { name: string; moving: boolean; inverse: boolean }[] = [];
  const edges = new Set<string>();
  for (let n = from; n !== lca; n = BY_ID[n].parent!) {
    up.push({ name: `T_${BY_ID[n].parent}_${n}`, moving: !!BY_ID[n].moving, inverse: false });
    edges.add(n);
  }
  const down: typeof up = [];
  for (let n = to; n !== lca; n = BY_ID[n].parent!) {
    down.push({ name: `T_${BY_ID[n].parent}_${n}`, moving: !!BY_ID[n].moving, inverse: true });
    edges.add(n);
  }
  return { factors: [...down, ...up.reverse()], edges, lca };
}

export function FrameTree() {
  const [from, setFrom] = useState("laser");
  const [to, setTo] = useState("map");
  const [next, setNext] = useState<"from" | "to">("from");
  const { factors, edges, lca } = route(from, to);

  const pick = (id: string) => {
    if (next === "from") {
      setFrom(id);
      setNext("to");
    } else {
      setTo(id);
      setNext("from");
    }
  };

  const nMoving = factors.filter((f) => f.moving).length;

  return (
    <VizFrame
      title="A tree of frames"
      hint={next === "from" ? "Tap the frame your point is in" : "Now tap the frame you want it in"}
      caption={
        <Legend
          items={[
            { color: C.grad, label: "changes every loop", shape: "line" },
            { color: C.lineStrong, label: "fixed (bolted on)", shape: "line" },
            { color: C.a, label: "point is in" },
            { color: C.signal, label: "want it in" },
          ]}
        />
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A tree of robot frames: map, odom, base_link, laser, camera, arm_base and gripper">
        {NODES.filter((n) => n.parent).map((n) => {
          const p = BY_ID[n.parent!];
          const on = edges.has(n.id);
          const midX = (n.x + p.x) / 2;
          const midY = (n.y + p.y) / 2;
          const path = `M${p.x} ${p.y + BH / 2} C${p.x} ${midY}, ${n.x} ${midY}, ${n.x} ${n.y - BH / 2}`;
          return (
            <g key={n.id}>
              {on && <path d={path} fill="none" stroke={C.ink} strokeWidth={7} opacity={0.14} strokeLinecap="round" />}
              <path d={path} fill="none" stroke={n.moving ? C.grad : C.lineStrong} strokeWidth={on ? 3 : 2} strokeDasharray={n.moving ? "6 4" : undefined} />
              {n.moving && (
                <text x={n.x + (n.x === p.x ? 10 : 10)} y={midY + 4} fontSize={11.5} fill={C.gradInk}>
                  {n.moving}
                </text>
              )}
            </g>
          );
        })}
        {NODES.map((n) => {
          const isFrom = n.id === from;
          const isTo = n.id === to;
          const ring = isFrom ? C.a : isTo ? C.signal : null;
          return (
            <g
              key={n.id}
              onClick={() => pick(n.id)}
              style={{ cursor: "pointer" }}
              role="button"
              aria-label={`frame ${n.id}`}
            >
              {ring && <rect x={n.x - BW / 2 - 5} y={n.y - BH / 2 - 5} width={BW + 10} height={BH + 10} rx={14} fill="none" stroke={ring} strokeWidth={2.4} />}
              <rect
                x={n.x - BW / 2}
                y={n.y - BH / 2}
                width={BW}
                height={BH}
                rx={10}
                fill={n.id === lca && from !== to ? mix(C.ink, 0.08, C.surface2) : C.surface2}
                stroke={C.ink3}
                strokeWidth={1.4}
              />
              <text x={n.x} y={n.y + 4.5} textAnchor="middle" fontSize={13} fontWeight={600} fill={C.ink} fontFamily="var(--font-geist-mono), monospace">
                {n.id}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="border-t border-line px-5 py-4 text-sm text-ink-2">
        {from === to ? (
          <p>Same frame: nothing to multiply.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 font-mono text-[13px]">
              <span className="font-semibold">
                <span style={{ color: C.ink }}>T_</span>
                <span style={{ color: C.signal }}>{to}</span>
                <span style={{ color: C.ink }}>_</span>
                <span style={{ color: C.a }}>{from}</span>
              </span>
              <span>=</span>
              {factors.map((f, i) => (
                <Fragment key={f.name + i}>
                  {i > 0 && <span className="text-ink-3">@</span>}
                  <span
                    className="rounded-md border px-1.5 py-0.5"
                    style={{ borderColor: f.moving ? C.grad : C.line, color: f.moving ? C.gradInk : C.ink2 }}
                  >
                    {f.inverse ? `inv(${f.name})` : f.name}
                  </span>
                </Fragment>
              ))}
            </div>
            <p className="mt-2 leading-snug">
              Up from <span style={{ color: C.a }}>{from}</span> to <span className="font-mono">{lca}</span>
              {lca !== to && (
                <>
                  , then down to <span style={{ color: C.signal }}>{to}</span> (going down an edge means inverting it)
                </>
              )}
              . {factors.length} transform{factors.length > 1 ? "s" : ""}, {nMoving === 0 ? "none" : nMoving} of them changing every loop.
            </p>
          </>
        )}
      </div>
    </VizFrame>
  );
}
