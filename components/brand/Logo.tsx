"use client";

import { useEffect, useRef } from "react";
import clsx from "clsx";
import { HAND_R, MARK, REST, SHOULDER, armPose, linkPath } from "./mark";

/**
 * The learn.robotics mark: a two-link arm whose hand (the orange dot) has reached its target.
 * It's the picture behind the whole course — sense where you are, work out the move, act,
 * repeat until you're there. `animated` lets the arm swing in and settle like a tuned controller.
 */

// A pose the arm swings in from when animated.
const START = { t1: 128, t2: -18 };
const S = SHOULDER;

export function LogoMark({
  className,
  animated = false,
  loop = false,
}: {
  className?: string;
  animated?: boolean;
  loop?: boolean;
}) {
  const links = useRef<SVGPathElement>(null);
  const elbow = useRef<SVGCircleElement>(null);
  const hand = useRef<SVGCircleElement>(null);

  useEffect(() => {
    if (!animated || !links.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let start = performance.now();
    const tick = (now: number) => {
      let t = (now - start) / 1000;
      if (loop && t > 5) {
        start = now;
        t = 0;
      }
      // Each joint is an under-damped second-order system settling on its target angle,
      // the same step response you'll tune in chapter 5. The elbow lags the shoulder a little.
      const k1 = Math.exp(-2.4 * t) * Math.cos(5.2 * t);
      const k2 = Math.exp(-2.1 * Math.max(0, t - 0.08)) * Math.cos(4.6 * Math.max(0, t - 0.08));
      const t1 = REST.t1 + (START.t1 - REST.t1) * k1;
      const t2 = REST.t2 + (START.t2 - REST.t2) * k2;
      const { e, h } = armPose(t1, t2);
      links.current?.setAttribute("d", linkPath(t1, t2));
      elbow.current?.setAttribute("cx", e.x.toFixed(2));
      elbow.current?.setAttribute("cy", e.y.toFixed(2));
      hand.current?.setAttribute("cx", h.x.toFixed(2));
      hand.current?.setAttribute("cy", h.y.toFixed(2));
      if (loop || t < 3.5) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animated, loop]);

  return (
    <svg viewBox="0 0 32 32" className={clsx("shrink-0", className)} aria-hidden>
      <path d={MARK.base} stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" />
      <path
        ref={links}
        d={MARK.links}
        stroke="currentColor"
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <circle cx={S.x} cy={S.y} r={2.5} fill="currentColor" />
      <circle ref={elbow} cx={MARK.elbow.x} cy={MARK.elbow.y} r={1.05} className="fill-bg" />
      <circle ref={hand} cx={MARK.hand.x} cy={MARK.hand.y} r={HAND_R} className="fill-signal" />
    </svg>
  );
}

export function Logo({ className, animated }: { className?: string; animated?: boolean }) {
  return (
    <span className={clsx("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark className="size-[1.6em] text-ink" animated={animated} />
      <span className="text-[1.05em]">
        learn<span className="text-signal">.</span>robotics
      </span>
    </span>
  );
}
