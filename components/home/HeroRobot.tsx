"use client";

import { useEffect, useRef, useState } from "react";
import { C, currentTheme, hexOf, rgbaOf, type Theme } from "@/lib/palette";
import { MAX_RANGE, N, OBSTACLES, ROBOT_R, W, createMCL, pathAt } from "./mcl";

/**
 * A real particle filter, localizing a robot live on the landing page.
 * The robot drives a loop around a small room and sweeps a laser. Every orange dot is one guess
 * of where it might be. Guesses that predict the laser readings well survive; the rest die out.
 * Every so often the robot is "kidnapped" (the guesses are scattered) and the cloud finds it again.
 */

export function HeroRobot() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const kidnapRef = useRef<() => void>(() => {});
  const [stats, setStats] = useState({ found: false, spread: 0, error: 0 });

  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext("2d")!;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mcl = createMCL(11);
    const st = mcl.state;
    kidnapRef.current = mcl.scatter;
    const advance = mcl.advance;

    /* ── drawing ── */
    let size = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      size = cv.clientWidth;
      cv.width = Math.round(size * dpr);
      cv.height = Math.round(size * dpr);
    };
    resize();

    let theme: Theme = currentTheme();
    let pal = palette(theme);
    function palette(t: Theme) {
      return {
        surface: hexOf(C.surface, t),
        line: hexOf(C.line, t),
        lineStrong: hexOf(C.lineStrong, t),
        ink: hexOf(C.ink, t),
        ink2: hexOf(C.ink2, t),
        ink3: hexOf(C.ink3, t),
        signal: hexOf(C.signal, t),
        beam: rgbaOf(C.a, 0.22, t),
        hit: hexOf(C.a, t),
        particle: rgbaOf(C.signal, 0.55, t),
        path: rgbaOf(C.ink, 0.13, t),
        hatch: rgbaOf(C.ink, 0.22, t),
        block: rgbaOf(C.ink, 0.06, t),
      };
    }

    const draw = () => {
      const t = currentTheme();
      if (t !== theme) {
        theme = t;
        pal = palette(t);
      }
      const k = (size / W) * dpr;
      const X = (x: number) => x * k;
      const Y = (y: number) => (W - y) * k;
      ctx.fillStyle = pal.surface;
      ctx.fillRect(0, 0, cv.width, cv.height);

      // engineering-paper grid
      ctx.lineWidth = dpr;
      for (let g = 0.5; g < W; g += 0.5) {
        ctx.strokeStyle = g % 2.5 === 0 ? pal.lineStrong : pal.line;
        ctx.globalAlpha = g % 2.5 === 0 ? 0.55 : 0.6;
        ctx.beginPath();
        ctx.moveTo(X(g), 0);
        ctx.lineTo(X(g), cv.height);
        ctx.moveTo(0, Y(g));
        ctx.lineTo(cv.width, Y(g));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // the route
      ctx.strokeStyle = pal.path;
      ctx.lineWidth = 1.5 * dpr;
      ctx.setLineDash([5 * dpr, 6 * dpr]);
      ctx.beginPath();
      for (let s = 0; s <= 200; s++) {
        const p = pathAt((s / 200) * Math.PI * 2);
        if (s === 0) ctx.moveTo(X(p.x), Y(p.y));
        else ctx.lineTo(X(p.x), Y(p.y));
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // obstacles: hatched like a section on a technical drawing
      for (const o of OBSTACLES) {
        const x = X(o.x0), y = Y(o.y1), w = X(o.x1) - X(o.x0), h = Y(o.y0) - Y(o.y1);
        ctx.fillStyle = pal.block;
        ctx.fillRect(x, y, w, h);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        ctx.beginPath();
        ctx.strokeStyle = pal.hatch;
        ctx.lineWidth = dpr;
        const gap = 7 * dpr;
        for (let d = -h; d < w; d += gap) {
          ctx.moveTo(x + d, y + h);
          ctx.lineTo(x + d + h, y);
        }
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = pal.ink2;
        ctx.lineWidth = 1.5 * dpr;
        ctx.strokeRect(x, y, w, h);
      }
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 3 * dpr;
      ctx.strokeRect(X(0) + 1.5 * dpr, Y(W) + 1.5 * dpr, X(W) - 3 * dpr, Y(0) - 3 * dpr);

      // laser
      ctx.strokeStyle = pal.beam;
      ctx.lineWidth = dpr;
      ctx.beginPath();
      for (const { a, r } of st.scan) {
        ctx.moveTo(X(st.truth.x), Y(st.truth.y));
        ctx.lineTo(X(st.truth.x + r * Math.cos(st.truth.theta + a)), Y(st.truth.y + r * Math.sin(st.truth.theta + a)));
      }
      ctx.stroke();
      ctx.fillStyle = pal.hit;
      for (const { a, r } of st.scan) {
        if (r >= MAX_RANGE) continue;
        ctx.beginPath();
        ctx.arc(X(st.truth.x + r * Math.cos(st.truth.theta + a)), Y(st.truth.y + r * Math.sin(st.truth.theta + a)), 2.2 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      // particles: the robot's guesses
      ctx.strokeStyle = pal.particle;
      ctx.fillStyle = pal.particle;
      ctx.lineWidth = 1.2 * dpr;
      for (const p of st.particles) {
        const px = X(p.x), py = Y(p.y);
        ctx.beginPath();
        ctx.arc(px, py, 1.7 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(p.theta) * 5 * dpr, py - Math.sin(p.theta) * 5 * dpr);
        ctx.stroke();
      }

      // the real robot
      const rx = X(st.truth.x), ry = Y(st.truth.y), rr = ROBOT_R * k;
      ctx.fillStyle = pal.surface;
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 2.2 * dpr;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + Math.cos(st.truth.theta) * rr, ry - Math.sin(st.truth.theta) * rr);
      ctx.stroke();

      // its best guess, once the cloud agrees
      if (st.found) {
        const ex = X(st.est.x), ey = Y(st.est.y), er = (ROBOT_R + 0.2) * k;
        ctx.strokeStyle = pal.signal;
        ctx.lineWidth = 2.4 * dpr;
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(st.est.theta) * er, ey - Math.sin(st.est.theta) * er);
        ctx.lineTo(ex + Math.cos(st.est.theta) * (er + 9 * dpr), ey - Math.sin(st.est.theta) * (er + 9 * dpr));
        ctx.stroke();
      }
    };

    const ro = new ResizeObserver(() => {
      resize();
      draw();
    });
    ro.observe(cv);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(cv);

    let raf = 0;
    let last = performance.now();
    let frame = 0;
    const report = () => setStats({ found: st.found, spread: st.spread, error: mcl.error() });

    if (reduced) {
      // One still frame of a localized robot, no motion.
      for (let k = 0; k < 600 && !st.found; k++) advance(1 / 30);
      draw();
      report();
    } else {
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!visible) return;
        advance(dt);
        draw();
        if (frame++ % 8 === 0) report();
      };
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  return (
    <div className="relative">
      <canvas
        ref={canvas}
        className="aspect-square w-full"
        role="img"
        aria-label="A robot driving around a room with a laser scanner while a cloud of particles works out where it is"
      />
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5 font-mono text-[11px]">
        <span className="rounded-full border border-line bg-bg/80 px-2.5 py-1 text-ink-2 backdrop-blur">particle filter</span>
        <span className="rounded-full border border-line bg-bg/80 px-2.5 py-1 text-ink-3 backdrop-blur">
          guesses <span className="text-signal tabular-nums">{N}</span>
        </span>
        <span className="rounded-full border border-line bg-bg/80 px-2.5 py-1 text-ink-3 backdrop-blur">
          {stats.found ? (
            <>
              error <span className="text-signal tabular-nums">{stats.error.toFixed(2)} m</span>
            </>
          ) : (
            <>
              <span className="text-data-b">lost</span> · searching
            </>
          )}
        </span>
      </div>
      <button
        onClick={() => kidnapRef.current()}
        className="absolute right-3 bottom-3 rounded-full border border-line-strong bg-bg/85 px-3 py-1.5 text-xs font-medium text-ink-2 backdrop-blur transition hover:border-ink-3 hover:text-ink"
      >
        Kidnap the robot
      </button>
    </div>
  );
}
