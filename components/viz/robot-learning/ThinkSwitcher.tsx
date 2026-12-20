"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Segmented, VizFrame, useInView, usePrefersReducedMotion } from "@/components/viz/kit";
import { C } from "@/lib/palette";

/**
 * The same sense–think–act loop with three different "think" boxes: rules people wrote, a policy
 * learned from reward in simulation, and a vision-language-action model. Switch between them to
 * see what goes in, what comes out, and where each one comes from.
 */

type Brain = {
  label: string;
  robot: string;
  sense: string;
  extra?: string;
  think: string;
  out: string;
  act: string;
  made: string;
  good: string;
  hard: string;
};

const BRAINS: Record<string, Brain> = {
  written: {
    label: "Written by people",
    robot: "A warehouse robot crossing the floor",
    sense: "Lidar, wheel encoders, IMU",
    extra: "plus a map and a goal",
    think: "A particle filter works out where it is, A* plans a route, pure pursuit and PID follow it",
    out: "Wheel speeds",
    act: "Two wheel motors",
    made: "Engineers write every rule and tune every gain.",
    good: "Predictable. You can test it, explain it and prove things about it.",
    hard: "Skills nobody can write down, and messy, cluttered scenes.",
  },
  rl: {
    label: "Learned from reward",
    robot: "A four-legged robot on rough ground",
    sense: "Joint angles and speeds, IMU, sometimes a height map of the ground ahead",
    extra: "plus a command: walk this way at this speed",
    think: "A neural network policy, trained by trial and error over millions of tries in simulation",
    out: "Target angles for the 12 leg joints, many times a second",
    act: "12 joint motors, each with its own feedback loop",
    made: "Engineers build the simulator and design the reward. Trial and error does the rest.",
    good: "Agile, reactive control that's hard to write by hand: walking on rubble, recovering from slips, racing drones.",
    hard: "Writing the reward, the gap between simulation and reality, and the sheer number of tries.",
  },
  vla: {
    label: "Vision-language-action model",
    robot: "A robot arm tidying a table",
    sense: "Camera images and the arm's joint angles",
    extra: "plus an instruction in words: \u201cput the cup in the sink\u201d",
    think: "A large neural network, first trained on images and text from the web, then on many robot demonstrations",
    out: "A short chunk of arm and gripper motions",
    act: "Arm joints and gripper, through a low-level controller",
    made: "Huge datasets: web images and text, plus demonstrations, often from many kinds of robot.",
    good: "Following new instructions and handling objects it never saw in its robot data.",
    hard: "Needs lots of data and computing power, runs slower, and is hard to test or predict.",
  },
};

const STAGES = [
  { key: "sense", title: "Sense", color: C.a },
  { key: "think", title: "Think", color: C.violet },
  { key: "act", title: "Act", color: C.signal },
] as const;

export function ThinkSwitcher({ initial = "written" }: { initial?: keyof typeof BRAINS }) {
  const [brain, setBrain] = useState<string>(initial);
  const [active, setActive] = useState(1);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  const reduced = usePrefersReducedMotion();
  const b = BRAINS[brain];

  useEffect(() => {
    if (!inView || reduced) return;
    const id = setInterval(() => setActive((a) => (a + 1) % 3), 1200);
    return () => clearInterval(id);
  }, [inView, reduced]);

  const text = { sense: b.sense, think: b.think, act: b.act };

  return (
    <VizFrame
      title="One loop, three kinds of think"
      hint="Swap the think box"
      controls={
        <Segmented
          label="The think step is"
          options={Object.entries(BRAINS).map(([k, v]) => ({ value: k, label: v.label }))}
          value={brain}
          onChange={setBrain}
        />
      }
      caption={
        <>
          Example: <span className="text-ink">{b.robot.toLowerCase()}</span>. The loop is the same in all three; only what
          fills the think box changes.
        </>
      }
    >
      <div ref={ref} className="px-4 pt-6 pb-4 sm:px-6">
        <div className="grid grid-cols-[1fr_auto_1.25fr_auto_1fr] items-stretch gap-1.5 sm:gap-3">
          {STAGES.map((s, i) => (
            <div key={s.key} className="contents">
              <div
                className={clsx(
                  "flex min-w-0 flex-col rounded-2xl border bg-surface-2 p-2.5 transition-all duration-500 sm:p-4",
                  active === i || reduced ? "scale-[1.02]" : "opacity-75",
                )}
                style={{ borderColor: active === i || reduced ? s.color : C.line, borderWidth: s.key === "think" ? 2 : 1 }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} />
                  <span className="text-sm font-semibold sm:text-base" style={{ color: s.color }}>
                    {s.title}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-snug text-ink sm:text-sm">{text[s.key]}</p>
                {s.key === "sense" && b.extra && <p className="mt-1.5 text-[11px] leading-snug text-ink-3 sm:text-xs">{b.extra}</p>}
              </div>
              {i < 2 && (
                <div className="flex flex-col items-center justify-center gap-1">
                  <svg viewBox="0 0 20 20" className="w-3 sm:w-5" aria-hidden>
                    <path d="M3 10h12m-4-4 4 4-4 4" stroke={C.lineStrong} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="mt-3 text-center text-xs text-ink-3 sm:text-sm">
          What comes out of think: <span className="font-medium" style={{ color: C.signal }}>{b.out}</span>
        </p>
        <dl className="mt-4 grid gap-3 border-t border-line pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs font-medium tracking-wide text-ink-3 uppercase">Where it comes from</dt>
            <dd className="mt-1 leading-snug text-ink-2">{b.made}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium tracking-wide uppercase" style={{ color: C.good }}>
              Good at
            </dt>
            <dd className="mt-1 leading-snug text-ink-2">{b.good}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium tracking-wide uppercase" style={{ color: C.b }}>
              Struggles with
            </dt>
            <dd className="mt-1 leading-snug text-ink-2">{b.hard}</dd>
          </div>
        </dl>
      </div>
    </VizFrame>
  );
}
