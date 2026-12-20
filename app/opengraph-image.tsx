import { ImageResponse } from "next/og";
import fs from "node:fs/promises";
import path from "node:path";
import { HEX } from "@/lib/palette";
import { MARK } from "@/components/brand/mark";

const C = HEX.light;

export const alt = "learn.robotics — understand robots by building them";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const font = (p: string) => fs.readFile(path.join(process.cwd(), "node_modules", p));

export default async function OG() {
  const [semibold, regular, serif] = await Promise.all([
    font("geist/dist/fonts/geist-sans/Geist-SemiBold.ttf"),
    font("geist/dist/fonts/geist-sans/Geist-Regular.ttf"),
    font("@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff"),
  ]);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 80,
          background: C.bg,
          color: C.ink,
          fontFamily: "Geist",
          backgroundImage: `linear-gradient(${C.line} 1px, transparent 1px), linear-gradient(90deg, ${C.line} 1px, transparent 1px)`,
          backgroundSize: "30px 30px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 44, fontWeight: 600 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <path d={MARK.base} stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" />
            <path d={MARK.links} stroke={C.ink} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <circle cx={MARK.shoulder.x} cy={MARK.shoulder.y} r="2.5" fill={C.ink} />
            <circle cx={MARK.elbow.x} cy={MARK.elbow.y} r="1.05" fill={C.bg} />
            <circle cx={MARK.hand.x} cy={MARK.hand.y} r={MARK.handR} fill={C.signal} />
          </svg>
          <div style={{ display: "flex" }}>
            <span>learn</span>
            <span style={{ color: C.signal }}>.</span>
            <span>robotics</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 104, fontWeight: 600, letterSpacing: -4, lineHeight: 1.02 }}>
            <span>Understand robots</span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
              <span>by</span>
              <span style={{ color: C.signal, fontFamily: "Instrument Serif", fontWeight: 400, fontSize: 124, letterSpacing: -1 }}>building</span>
              <span>them.</span>
            </div>
          </div>
          <div style={{ fontSize: 34, color: C.ink2, fontWeight: 400 }}>
            Simulations you can poke, real Python, a robot to program every chapter.
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: semibold, weight: 600, style: "normal" },
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Instrument Serif", data: serif, weight: 400, style: "normal" },
      ],
    },
  );
}
