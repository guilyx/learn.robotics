"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Segmented, VizFrame, useInView, usePrefersReducedMotion } from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * The sense–think–act loop, with real robots. A pulse walks around the loop;
 * pick a robot to see what each stage is for it.
 */

type Example = { sense: string; think: string; act: string; rate: string; name: string };

const EXAMPLES: Record<string, Example> = {
  vacuum: {
    name: "Robot vacuum",
    sense: "Bump and cliff sensors, wheel encoders",
    think: "Hit something? Back up and turn.",
    act: "Two wheel motors, brushes",
    rate: "about 50 times a second",
  },
  car: {
    name: "Self-driving car",
    sense: "Cameras, radar, lidar, GPS",
    think: "Where's the lane? Brake or steer?",
    act: "Steering, throttle, brakes",
    rate: "10 to 100 times a second",
  },
  arm: {
    name: "Factory arm",
    sense: "Joint encoders, force sensor, camera",
    think: "How far is the gripper from the part?",
    act: "Six joint motors, a gripper",
    rate: "up to 1000 times a second",
  },
  rover: {
    name: "Mars rover",
    sense: "Stereo cameras, motion sensor, sun sensor",
    think: "Which path avoids the rocks?",
    act: "Six wheels, four of them steer",
    rate: "every few seconds, slowly and carefully",
  },
};

const STAGES = [
  { key: "sense", title: "Sense", sub: "measure the world", color: C.a },
  { key: "think", title: "Think", sub: "decide what to do", color: C.violet },
  { key: "act", title: "Act", sub: "change the world", color: C.signal },
] as const;

export function SenseThinkActLoop({ initial = "vacuum" }: { initial?: keyof typeof EXAMPLES }) {
  const [ex, setEx] = useState<string>(initial);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const e = EXAMPLES[ex];

  useEffect(() => {
    if (!inView || reduced) return;
    const id = setInterval(() => setActive((a) => (a + 1) % 3), 1100);
    return () => clearInterval(id);
  }, [inView, reduced]);

  return (
    <VizFrame
      title="The loop every robot runs"
      hint="Pick a robot"
      controls={
        <Segmented
          options={Object.entries(EXAMPLES).map(([k, v]) => ({ value: k, label: v.name }))}
          value={ex}
          onChange={setEx}
        />
      }
      caption={
        <>
          A {e.name.toLowerCase()} goes round this loop <span className="text-ink">{e.rate}</span>. Acting changes the
          world, so the next measurement is different, and so on.
        </>
      }
    >
      <div ref={ref} className="px-4 pt-6 pb-4 sm:px-6">
        <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-stretch gap-1.5 sm:gap-3">
          {STAGES.map((s, i) => (
            <div key={s.key} className="contents">
              <div
                className={clsx(
                  "flex min-w-0 flex-col rounded-2xl border bg-surface-2 p-2.5 transition-all duration-500 sm:p-4",
                  active === i || reduced ? "scale-[1.02]" : "opacity-70",
                )}
                style={{ borderColor: active === i || reduced ? s.color : C.line }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
                  <span className="text-sm font-semibold sm:text-base" style={{ color: s.color }}>
                    {s.title}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-ink-3 sm:text-xs">{s.sub}</p>
                <p className="mt-2 text-xs leading-snug text-ink sm:mt-3 sm:text-sm">{e[s.key]}</p>
              </div>
              {i < 2 && (
                <svg viewBox="0 0 20 20" className="w-3 self-center sm:w-5" aria-hidden>
                  <path d="M3 10h12m-4-4 4 4-4 4" stroke={C.lineStrong} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          ))}
        </div>
        {/* the way back: acting changes what the robot will sense next */}
        <svg viewBox="0 0 560 46" className="mt-1 w-full" aria-hidden>
          <path
            d="M465 4 V22 Q465 36 451 36 H109 Q95 36 95 22 V10"
            fill="none"
            stroke={C.lineStrong}
            strokeWidth={2}
            strokeDasharray="4 10"
            className="animate-[dash_1s_linear_infinite] motion-reduce:animate-none"
          />
          <path d="M89 14 L95 4 L101 14" fill="none" stroke={C.lineStrong} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <text x={280} y={30} textAnchor="middle" fontSize={13} fill={C.ink3} stroke={C.surface} strokeWidth={6} paintOrder="stroke">
            the world changes, so the next reading is new
          </text>
        </svg>
      </div>
    </VizFrame>
  );
}
