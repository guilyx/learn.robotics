"use client";

import { C } from "@/lib/palette";
import { Label } from "@/components/viz/kit";
import { BOT, deg } from "./rolling";

/**
 * A two-wheeled balancing robot seen from the side: a wheel on the ground and a tall body
 * pivoting on the axle, tilted by `th` (radians, positive = leaning forward, to the right).
 * `x` (metres travelled) turns the wheel's spokes. `k` is pixels per metre.
 */
export function BalanceBody({ cx, ground, k, th, x, label }: { cx: number; ground: number; k: number; th: number; x: number; label?: boolean }) {
  const r = BOT.wheelR * k;
  const ay = ground - r;
  const top = 0.74 * k;
  const bw = 0.13 * k;
  const com = BOT.l * k;
  const spin = deg(x / BOT.wheelR);
  const cosT = Math.cos(th);
  const sinT = Math.sin(th);
  const comPt = { x: cx + sinT * com, y: ay - cosT * com };
  return (
    <g>
      <g transform={`rotate(${deg(th)} ${cx} ${ay})`}>
        <rect x={cx - bw / 2} y={ay - top} width={bw} height={top + r * 0.2} rx={bw / 2.6} fill={C.surface} stroke={C.ink} strokeWidth={2.2} />
        <rect x={cx - bw / 2 + 5} y={ay - top + 10} width={bw - 10} height={bw * 0.6} rx={3} fill={C.surface3} stroke={C.ink2} strokeWidth={1.2} />
        <circle cx={cx} cy={ay - com} r={6} fill={C.ink} />
        <circle cx={cx} cy={ay - com} r={6} fill="none" stroke={C.surface} strokeWidth={1.2} />
      </g>
      <g transform={`rotate(${spin} ${cx} ${ay})`}>
        <circle cx={cx} cy={ay} r={r} fill={C.surface2} stroke={C.ink} strokeWidth={2.4} />
        {[0, 60, 120].map((a) => (
          <line
            key={a}
            x1={cx - Math.cos((a * Math.PI) / 180) * (r - 3)}
            y1={ay - Math.sin((a * Math.PI) / 180) * (r - 3)}
            x2={cx + Math.cos((a * Math.PI) / 180) * (r - 3)}
            y2={ay + Math.sin((a * Math.PI) / 180) * (r - 3)}
            stroke={C.ink2}
            strokeWidth={1.4}
          />
        ))}
      </g>
      <circle cx={cx} cy={ay} r={3.4} fill={C.ink} />
      {label && (
        <Label x={comPt.x + 14} y={comPt.y + 4} anchor="start" color={C.ink2} size={12}>
          centre of mass
        </Label>
      )}
    </g>
  );
}
