"use client";

import { useState } from "react";
import { Arrow, Label, Readout, RobotGlyph, Slider, VizButton, VizFrame, scaleLinear, useReadableFontSize } from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";

/**
 * One Q-learning update, on a number line. The robot in cell s moves right, gets reward r and
 * lands in s′, whose best Q-value is 8. The target is r + γ·8; the update moves Q(s, right) a
 * fraction α of the way from its old value to the target. Press Update again to see repeated
 * experience of the same move walk Q towards the target.
 */

const W = 560;
const H = 292;
const GAMMA = 0.9;
const NEXT_Q = [5.2, 8, 3.1, 6.6]; // up, right, down, left in s′
const NEXT_BEST = Math.max(...NEXT_Q);
const NL = scaleLinear([-6, 10], [40, W - 30]); // the number line
const LINE_Y = 226;
const CS = 84; // cell size
const CELLS_Y = 34;
const S_X = 170;
const S2_X = S_X + CS;

function tri(cx: number, cy: number, a: number, h: number) {
  const pts = [
    [cx, cy],
    [cx - h, cy - h],
    [cx + h, cy - h],
  ]; // pointing up, then rotate
  const rot = [0, Math.PI / 2, Math.PI, -Math.PI / 2][a];
  return pts
    .map(([x, y]) => {
      const dx = x - cx;
      const dy = y - cy;
      return `${(cx + dx * Math.cos(rot) - dy * Math.sin(rot)).toFixed(1)},${(cy + dx * Math.sin(rot) + dy * Math.cos(rot)).toFixed(1)}`;
    })
    .join(" ");
}

export function QUpdate() {
  const [alpha, setAlpha] = useState(0.5);
  const [r, setR] = useState(-1);
  const [q, setQ] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [n, setN] = useState(0);
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11.5, 17);

  const target = r + GAMMA * NEXT_BEST;
  const shown = n > 0;
  const reset = () => {
    setQ(0);
    setPrev(null);
    setN(0);
  };
  const update = () => {
    setPrev(q);
    setQ(q + alpha * (target - q));
    setN(n + 1);
  };
  const f1 = (v: number) => v.toFixed(2).replace("-", "−");

  const cy = CELLS_Y + CS / 2;
  const qColor = (v: number) => (v >= 0 ? mix(C.signal, 0.08 + 0.45 * Math.min(1, v / 10)) : mix(C.b, 0.08 + 0.4 * Math.min(1, -v / 10)));

  return (
    <VizFrame
      title="One update, step by step"
      hint="Press Update"
      readouts={
        <>
          <Readout label="target r + γ × 8" value={shown ? f1(target) : "?"} color={C.a} />
          <Readout label="error" value={shown && prev !== null ? f1(target - prev) : "?"} color={C.b} />
          <Readout label="Q(s, right)" value={f1(q)} color={C.signal} big />
        </>
      }
      controls={
        <>
          <Slider label="Learning rate α" value={alpha} min={0.05} max={1} step={0.05} onChange={(v) => { setAlpha(v); reset(); }} format={(v) => v.toFixed(2)} />
          <Slider label="Reward r for this move" value={r} min={-5} max={5} step={1} onChange={(v) => { setR(v); reset(); }} format={(v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0")} />
          <div className="flex items-end gap-2">
            <VizButton variant="primary" onClick={update}>
              Update
            </VizButton>
            <VizButton onClick={reset}>Reset Q to 0</VizButton>
          </div>
          <p className="self-end text-xs text-ink-3">{n === 0 ? "Not updated yet." : `Updated ${n} time${n > 1 ? "s" : ""}, as if the robot made this move ${n} time${n > 1 ? "s" : ""}.`}</p>
        </>
      }
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="A Q-value moving towards its target on a number line">
        <g ref={fsRef}>
          {/* cell s and cell s′ */}
          <rect x={S_X - CS / 2} y={CELLS_Y} width={CS} height={CS} fill={C.surface} stroke={C.lineStrong} />
          <rect x={S2_X - CS / 2} y={CELLS_Y} width={CS} height={CS} fill={C.surface} stroke={C.lineStrong} />
          {/* the triangle being updated in s */}
          <polygon points={tri(S_X, cy, 1, CS / 2)} fill={qColor(q)} stroke={C.signal} strokeWidth={2} />
          <RobotGlyph x={S_X - 14} y={cy} theta={0} r={11} />
          <Label x={S_X} y={CELLS_Y - 10} color={C.ink2} size={fs}>
            cell s
          </Label>
          {/* s′ with its four Q-values */}
          {NEXT_Q.map((v, a) => (
            <polygon key={a} points={tri(S2_X, cy, a, CS / 2)} fill={qColor(v)} stroke={C.line} />
          ))}
          {NEXT_Q.map((v, a) => {
            const off = CS * 0.3;
            const dx = [0, off, 0, -off][a];
            const dy = [-off, 0, off, 0][a];
            return (
              <text
                key={a}
                x={S2_X + dx}
                y={cy + dy + fs * 0.35}
                textAnchor="middle"
                fontSize={fs * (v === NEXT_BEST ? 1.05 : 0.9)}
                fontWeight={v === NEXT_BEST ? 700 : 400}
                fontFamily="var(--font-geist-mono), monospace"
                fill={v === NEXT_BEST ? C.signal : C.ink3}
              >
                {v}
              </text>
            );
          })}
          <Label x={S2_X} y={CELLS_Y - 10} color={C.ink2} size={fs}>
            {"cell s′"}
          </Label>
          {/* the move and its reward */}
          <Arrow from={{ x: S_X + 6, y: CELLS_Y + CS + 24 }} to={{ x: S2_X - 6, y: CELLS_Y + CS + 24 }} color={C.ink2} width={1.8} />
          <Label x={(S_X + S2_X) / 2} y={CELLS_Y + CS + 46} color={r >= 0 ? C.a : C.b} size={fs} weight={600}>
            {`move right, reward ${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r)}`}
          </Label>
          <text x={S2_X + CS / 2 + 22} y={cy - 22} fontSize={fs} fill={C.ink2}>
            best Q in s′: <tspan fill={C.signal} fontWeight={700}>8</tspan>
          </text>
          <text x={S2_X + CS / 2 + 22} y={cy + 4} fontSize={fs} fill={C.ink3}>
            discount γ = 0.9
          </text>
          <text x={S2_X + CS / 2 + 22} y={cy + 30} fontSize={fs} fill={C.ink3}>
            {`learning rate α = ${alpha.toFixed(2)}`}
          </text>

          {/* number line */}
          <line x1={NL(-6)} x2={NL(10)} y1={LINE_Y} y2={LINE_Y} stroke={C.lineStrong} strokeWidth={1.5} />
          {[-6, -4, -2, 0, 2, 4, 6, 8, 10].map((t) => (
            <g key={t}>
              <line x1={NL(t)} x2={NL(t)} y1={LINE_Y - 4} y2={LINE_Y + 4} stroke={C.lineStrong} />
              <text x={NL(t)} y={LINE_Y + 8 + fs} textAnchor="middle" fontSize={fs * 0.92} fill={C.ink3} fontFamily="var(--font-geist-mono), monospace">
                {String(t).replace("-", "−")}
              </text>
            </g>
          ))}
          {shown && (
            <g>
              <line x1={NL(target)} x2={NL(target)} y1={LINE_Y - 30} y2={LINE_Y + 2} stroke={C.a} strokeWidth={2.5} />
              <Label x={NL(target)} y={LINE_Y - 36} color={C.a} size={fs} weight={600}>
                target
              </Label>
              {prev !== null && Math.abs(target - prev) > 0.05 && (
                <g>
                  <line x1={NL(prev)} x2={NL(target)} y1={LINE_Y + 2 + fs * 2.4} y2={LINE_Y + 2 + fs * 2.4} stroke={C.b} strokeWidth={1.5} />
                  <line x1={NL(prev)} x2={NL(prev)} y1={LINE_Y + fs * 2} y2={LINE_Y + 4 + fs * 2.8} stroke={C.b} strokeWidth={1.5} />
                  <line x1={NL(target)} x2={NL(target)} y1={LINE_Y + fs * 2} y2={LINE_Y + 4 + fs * 2.8} stroke={C.b} strokeWidth={1.5} />
                  <Label x={(NL(prev) + NL(target)) / 2} y={LINE_Y + 6 + fs * 3.6} color={C.b} size={fs * 0.92}>
                    error
                  </Label>
                </g>
              )}
              {prev !== null && Math.abs(q - prev) > 0.05 && (
                <Arrow from={{ x: NL(prev), y: LINE_Y - 12 }} to={{ x: NL(q), y: LINE_Y - 12 }} color={C.grad} width={3} head={9} />
              )}
            </g>
          )}
          {prev !== null && <circle cx={NL(prev)} cy={LINE_Y} r={6} fill={C.surface} stroke={C.signal} strokeWidth={1.8} opacity={0.7} />}
          <circle cx={NL(q)} cy={LINE_Y} r={7.5} fill={C.signal} stroke={C.surface} strokeWidth={2} />
          <Label x={NL(q)} y={LINE_Y - 26 - (shown && Math.abs(q - target) < 1.2 ? 16 : 0)} color={C.signal} size={fs} weight={600}>
            Q
          </Label>
        </g>
      </svg>
    </VizFrame>
  );
}
