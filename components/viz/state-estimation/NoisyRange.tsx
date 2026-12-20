"use client";

import { useEffect, useRef, useState } from "react";
import {
  Axes,
  HatchDefs,
  Label,
  Obstacle,
  Readout,
  RobotGlyph,
  Slider,
  VizButton,
  VizFrame,
  scaleLinear,
  ticks,
  useAnimationFrame,
  useInView,
  usePrefersReducedMotion,
  useReadableFontSize,
  useSvgIds,
} from "@/components/viz/kit";
import { C, mix } from "@/lib/palette";
import { gaussPdf, meanStd, normals } from "./estimation";

/**
 * A range sensor aimed at a wall exactly 2 m away. Every reading = truth + bias + noise.
 * The readings pile up into a histogram, and a bell curve appears. Optional bias slider and a
 * Calibrate button show that averaging can't remove bias, but calibration can.
 */

const W = 560;
const H = 416;
const TRUE_D = 2.0;
const MAX_N = 1000;
const STD_NORMALS = normals(6, MAX_N);

// The scene, drawn to scale (same pixels per metre both ways).
const SX = scaleLinear([-0.3, 2.45], [16, 544]);
const SY = 74;
// The zoomed-in histogram.
const LO = 1.9;
const HI = 2.1;
const HX = scaleLinear([LO, HI], [72, 528]);
const HB = 358;
const HT = 170;
const BIN = 0.0025;
const NBINS = Math.round((HI - LO) / BIN);

export function NoisyRange({
  showBias = false,
  initialSigma = 1,
  initialBias = 0,
  autoStart,
}: {
  showBias?: boolean;
  initialSigma?: number;
  initialBias?: number;
  /** Start taking readings as soon as the visual is on screen (default: yes, unless showing bias). */
  autoStart?: boolean;
}) {
  const auto = autoStart ?? !showBias;
  const [sigmaCm, setSigmaCm] = useState(Number(initialSigma));
  const [biasCm, setBiasCm] = useState(Number(initialBias));
  const [correction, setCorrection] = useState(0); // metres subtracted from each reading
  const [n, setN] = useState(0);
  const [playing, setPlaying] = useState(auto);
  const reduced = usePrefersReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const ids = useSvgIds();
  const [fsRef, fs] = useReadableFontSize<SVGGElement>(11);
  const k = fs / 11;
  const acc = useRef(0);

  // With reduced motion, don't animate by itself: start with the whole pile instead.
  useEffect(() => {
    if (reduced && auto) {
      setN(MAX_N);
      setPlaying(false);
    }
  }, [reduced, auto]);

  useAnimationFrame((dt) => {
    // a few slow readings first, so each one is visible, then faster
    const rate = n < 12 ? 5 : n < 60 ? 25 : 160;
    acc.current += Math.max(0, dt) * rate;
    const add = Math.floor(acc.current);
    if (add > 0) {
      acc.current -= add;
      setN((v) => Math.min(MAX_N, v + add));
    }
  }, playing && inView && n < MAX_N);

  const sigma = sigmaCm / 100;
  const bias = biasCm / 100;
  const count = Math.floor(n);
  const readings = STD_NORMALS.slice(0, count).map((e) => TRUE_D + bias + sigma * e - correction);
  const { mean, std } = meanStd(readings);
  const latest = count > 0 ? readings[count - 1] : null;

  const bins = new Array(NBINS).fill(0);
  for (const r of readings) {
    const b = Math.floor((r - LO) / BIN);
    if (b >= 0 && b < NBINS) bins[b]++;
  }
  const latestBin = latest === null ? -1 : Math.floor((latest - LO) / BIN);
  const peak = count > 1 && std > 0 ? count * BIN * gaussPdf(mean, mean, std) : 0;
  const yMax = Math.max(6, Math.max(...bins), peak) * 1.15;
  const HY = scaleLinear([0, yMax], [HB, HT]);

  let in1 = 0;
  let in2 = 0;
  for (const r of readings) {
    if (Math.abs(r - mean) <= std) in1++;
    if (Math.abs(r - mean) <= 2 * std) in2++;
  }
  const pct = (k: number) => `${Math.round((100 * k) / Math.max(1, count))}%`;

  const curve =
    count >= 20 && std > 0
      ? Array.from({ length: 161 }, (_, i) => {
          const x = LO + ((HI - LO) * i) / 160;
          return `${i ? "L" : "M"}${HX(x).toFixed(1)} ${HY(count * BIN * gaussPdf(x, mean, std)).toFixed(1)}`;
        }).join(" ")
      : "";

  const clampX = (x: number) => Math.min(HI, Math.max(LO, x));
  const offBy = mean - TRUE_D;

  const resetPile = () => {
    setN(0);
    acc.current = 0;
    setPlaying(true);
  };

  return (
    <VizFrame
      title="Ask the sensor a thousand times"
      hint={showBias ? "Take readings, then calibrate" : "Change the noise"}
      readouts={
        <>
          <Readout label="readings" value={count} />
          <Readout label="mean" value={count ? `${mean.toFixed(3)} m` : "–"} color={C.signal} />
          <Readout label="σ" value={count > 1 ? `${(std * 100).toFixed(2)} cm` : "–"} color={C.violet} />
          {showBias ? (
            <Readout
              label="mean − truth"
              value={count ? `${offBy >= 0 ? "+" : "−"}${Math.abs(offBy * 100).toFixed(1)} cm` : "–"}
              color={count && Math.abs(offBy) < 0.002 ? C.good : C.b}
              big
            />
          ) : (
            <Readout label="within ±1σ / ±2σ" value={count > 1 ? `${pct(in1)} / ${pct(in2)}` : "–"} />
          )}
        </>
      }
      controls={
        <>
          <Slider
            label="Noise σ"
            value={sigmaCm}
            min={0.5}
            max={3}
            step={0.1}
            onChange={setSigmaCm}
            format={(v) => `${v.toFixed(1)} cm`}
            color={C.violet}
          />
          {showBias && (
            <Slider
              label="Bias"
              value={biasCm}
              min={-4}
              max={4}
              step={0.5}
              onChange={setBiasCm}
              format={(v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)} cm`}
              color={C.b}
            />
          )}
          <div className="flex flex-wrap items-end gap-2">
            <VizButton variant="primary" onClick={() => (n >= MAX_N ? resetPile() : setPlaying((p) => !p))}>
              {n >= MAX_N ? "Start again" : playing ? "Pause" : "Take readings"}
            </VizButton>
            {showBias && (
              <VizButton onClick={() => setCorrection((c) => c + (mean - TRUE_D))} disabled={count < 20}>
                Calibrate
              </VizButton>
            )}
            <VizButton
              onClick={() => {
                setCorrection(0);
                resetPile();
              }}
            >
              Reset
            </VizButton>
          </div>
        </>
      }
      caption={
        showBias ? (
          correction !== 0 ? (
            <>
              Calibrated: every reading now has{" "}
              <span className="font-mono text-ink">{(correction * 100).toFixed(1)} cm</span> subtracted, the bias
              measured against this wall of known distance.
            </>
          ) : (
            "Each reading is 2 m + bias + noise. Bias moves the whole pile; noise only widens it."
          )
        ) : (
          "The wall is exactly 2 m away. Each new reading drops into the histogram below, which zooms in on the 20 cm around the wall."
        )
      }
    >
      <div ref={ref}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full select-none" role="img" aria-label="Readings from a range sensor piling up into a bell-shaped histogram">
          <g ref={fsRef} />
          <HatchDefs id={ids.hatch} />
          {/* the scene, to scale */}
          <line x1={SX(-0.3)} x2={SX(TRUE_D)} y1={SY + 18} y2={SY + 18} stroke={C.lineStrong} />
          <Obstacle x={SX(TRUE_D)} y={SY - 30} width={SX(2.45) - SX(TRUE_D)} height={48} hatchId={ids.hatch} />
          {latest !== null && (
            <g>
              <line x1={SX(0) + 14} x2={SX(latest)} y1={SY} y2={SY} stroke={C.a} strokeWidth={1.6} />
              <circle cx={SX(latest)} cy={SY} r={3.2} fill={C.a} stroke={C.surface} strokeWidth={1} />
            </g>
          )}
          <RobotGlyph x={SX(0)} y={SY} theta={0} r={14} />
          {/* dimension line: the true distance */}
          <g stroke={C.ink3} strokeWidth={1}>
            <line x1={SX(0)} x2={SX(TRUE_D)} y1={SY - 46} y2={SY - 46} />
            <line x1={SX(0)} x2={SX(0)} y1={SY - 52} y2={SY - 24} />
            <line x1={SX(TRUE_D)} x2={SX(TRUE_D)} y1={SY - 52} y2={SY - 34} />
          </g>
          <Label x={(SX(0) + SX(TRUE_D)) / 2} y={SY - 42} color={C.ink2} size={12 * k}>
            true distance 2.00 m
          </Label>
          <Label x={SX(2.45) - 4} y={SY + 22 + 12 * k} anchor="end" color={C.ink3} size={12 * k}>
            wall
          </Label>
          {/* detail box, opened out into the histogram below */}
          <rect x={SX(LO)} y={SY - 16} width={SX(HI) - SX(LO)} height={40} fill="none" stroke={C.ink3} strokeDasharray="3 3" />
          <line x1={SX(LO)} y1={SY + 24} x2={HX(LO)} y2={HT - 32} stroke={C.lineStrong} strokeDasharray="3 3" />
          <line x1={SX(HI)} y1={SY + 24} x2={HX(HI)} y2={HT - 32} stroke={C.lineStrong} strokeDasharray="3 3" />

          {/* histogram */}
          {count > 1 && std > 0 && (
            <g>
              <rect
                x={HX(clampX(mean - 2 * std))}
                width={Math.max(0, HX(clampX(mean + 2 * std)) - HX(clampX(mean - 2 * std)))}
                y={HT - 26}
                height={HB - HT + 26}
                fill={mix(C.violet, 0.06)}
              />
              <rect
                x={HX(clampX(mean - std))}
                width={Math.max(0, HX(clampX(mean + std)) - HX(clampX(mean - std)))}
                y={HT - 26}
                height={HB - HT + 26}
                fill={mix(C.violet, 0.13)}
              />
            </g>
          )}
          <Axes
            x={HX}
            y={HY}
            xTicks={[1.9, 1.95, 2, 2.05, 2.1]}
            yTicks={ticks(0, yMax / 1.15, 4).filter((v) => Number.isInteger(v))}
            xLabel="Reading (m)"
            yLabel="Count"
            xFormat={(v) => v.toFixed(2)}
            grid={false}
          />
          {bins.map((c, i) =>
            c > 0 ? (
              <rect
                key={i}
                x={HX(LO + i * BIN) + 0.5}
                width={HX(LO + BIN) - HX(LO) - 1}
                y={HY(c)}
                height={HB - HY(c)}
                fill={i === latestBin && playing && n < MAX_N ? C.a : mix(C.a, 0.45)}
                shapeRendering="crispEdges"
              />
            ) : null,
          )}
          {curve && <path d={curve} fill="none" stroke={C.a} strokeWidth={2} />}
          {/* truth and mean */}
          <line x1={HX(TRUE_D)} x2={HX(TRUE_D)} y1={HT - 26} y2={HB} stroke={C.ink} strokeWidth={1.5} strokeDasharray="5 4" />
          <Label x={HX(TRUE_D) - 6} y={HT - 12} anchor="end" color={C.ink} size={12 * k} weight={600}>
            truth
          </Label>
          {count > 0 && mean >= LO && mean <= HI && (
            <g>
              <line x1={HX(mean)} x2={HX(mean)} y1={HT - 26} y2={HB} stroke={C.signal} strokeWidth={2.2} />
              <Label x={HX(mean) + 6} y={HT - 12} anchor="start" color={C.signal} size={12 * k} weight={600}>
                mean
              </Label>
            </g>
          )}
          {count > 1 && std > 0 && mean + std < HI && (
            <Label x={HX(mean + std) + 3} y={HB - 8} anchor="start" color={C.violet} size={11 * k}>
              ±1σ
            </Label>
          )}
        </svg>
      </div>
    </VizFrame>
  );
}
