/**
 * learn.robotics colours for JS.
 *
 * Source of truth: the OKLCH definitions in scripts/palette.ts (two themes: "Whiteprint" light
 * and "Blueprint" dark). `npm run palette` regenerates lib/palette.generated.ts and app/palette.css
 * and re-checks contrast and colour-blind separation for both.
 *
 * Every C.* value is a CSS variable reference (e.g. "var(--color-data-a)"), so the same SVG
 * markup is correct in both themes with no re-render. Use them in SVG attributes, style props
 * and className-free inline styles. For canvas (which can't read CSS variables) use hexOf()/rgbOf().
 * Never hard-code hex in components.
 *
 * Meaning is consistent across the whole course:
 *   signal → the robot: its pose, plan, command, best estimate; the brand  (safety orange)
 *   a      → the world: measurements, sensor data, targets, ground truth  (blue)
 *   b      → error, obstacles, collisions, cost                          (crimson)
 *   grad   → motion: velocity, direction of change, gradients (yellow; gradInk for text)
 *   violet → hidden/internal state, uncertainty, deep dives
 *   good / bad → right / wrong
 *   axisX / axisY / axisZ → coordinate-frame axes, the robotics red-green-blue convention
 */
import { CSS_VAR, PALETTE } from "./palette.generated";

export type Theme = "light" | "dark";
type Key = keyof typeof CSS_VAR;

const v = <K extends Key>(k: K) => `var(${CSS_VAR[k]})` as const;

export const C = {
  bg: v("bg"),
  surface: v("surface"),
  surface2: v("surface2"),
  surface3: v("surface3"),
  line: v("line"),
  lineStrong: v("lineStrong"),
  ink: v("ink"),
  ink2: v("ink2"),
  ink3: v("ink3"),
  signal: v("signal"),
  signalDim: v("signalDim"),
  signalInk: v("signalInk"),
  a: v("a"),
  b: v("b"),
  grad: v("grad"),
  /** ochre that's safe for text and SVG labels (grad itself is for strokes and fills) */
  gradInk: v("gradInk"),
  violet: v("violet"),
  good: v("good"),
  bad: v("bad"),
  /** Frame axes, red-green-blue for x-y-z as in every robotics tool. Always label them too. */
  axisX: v("bad"),
  axisY: v("good"),
  axisZ: v("a"),
} as const;

/** Real hex values per theme, for places outside the page (share images, emails). */
export const HEX = PALETTE;

/** Extra categorical colours for more than two classes, in a colour-blind-checked order. */
export const CATEGORICAL = [C.a, C.b, C.good, C.grad, C.violet, C.signal] as const;

const pct = (x: number) => `${Math.round(Math.max(0, Math.min(1, x)) * 1000) / 10}%`;

/** A colour at reduced opacity (works with tokens and hex). */
export function withAlpha(color: string, alpha: number) {
  return `color-mix(in oklab, ${color} ${pct(alpha)}, transparent)`;
}

/**
 * Blend a colour over the surface into an opaque colour. Use for tiled cells (heatmaps,
 * region shading) so overlapping edges don't show seams.
 */
export function mix(color: string, alpha: number, over: string = C.surface) {
  return `color-mix(in oklab, ${color} ${pct(alpha)}, ${over})`;
}

/** Syntax colours shared by static code (Shiki) and the live editor (CodeMirror). */
export const CODE = {
  fg: v("codeFg"),
  comment: v("codeComment"),
  keyword: v("codeKeyword"),
  string: v("codeString"),
  number: v("codeNumber"),
  fn: v("codeFn"),
  punct: v("codePunct"),
  builtin: v("codeBuiltin"),
} as const;

/** Level colours (text-safe in both themes). */
export const LEVEL_COLOR = { explorer: v("explorer"), builder: v("builder"), researcher: v("researcher") } as const;

/* ───────────── theme state ───────────── */

/** The active theme from the <html> class. For React components use useTheme() from "@/lib/use-theme". */
export function currentTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/* ───────────── resolving to real colours (canvas, contrast maths) ───────────── */

const VAR_TO_KEY = Object.fromEntries(Object.entries(CSS_VAR).map(([k, name]) => [name, k])) as Record<string, Key>;

type Lab = [number, number, number];
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function hexToLab(hex: string): Lab {
  const n = parseInt(hex.slice(1, 7), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => lin(x / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function labToHex([L, A, B]: Lab) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((x) => Math.round(Math.min(1, Math.max(0, gam(Math.min(1, Math.max(0, x))))) * 255));
  return "#" + rgb.map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Split "a, b" at the top-level comma (ignores commas inside parentheses). */
function splitTop(s: string) {
  let depth = 0;
  const out: string[] = [];
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/**
 * Concrete hex for any colour this codebase produces (tokens, hex, our color-mix() strings)
 * in a given theme. Pure maths, so it gives the same answer on the server and the client.
 * Mixing with "transparent" is treated as mixing with the surface.
 */
export function hexOf(color: string, theme: Theme = currentTheme()): string {
  const c = color.trim();
  if (c.startsWith("#")) return c.length === 4 ? "#" + [...c.slice(1)].map((x) => x + x).join("") : c.slice(0, 7);
  const v = /^var\((--[\w-]+)\)$/.exec(c);
  if (v && VAR_TO_KEY[v[1]]) return PALETTE[theme][VAR_TO_KEY[v[1]]];
  if (c === "transparent") return PALETTE[theme].surface;
  const m = /^color-mix\(in oklab,\s*([\s\S]+)\)$/.exec(c);
  if (m) {
    const [first, second] = splitTop(m[1]);
    const pm = /^([\s\S]+?)\s+([\d.]+)%$/.exec(first);
    const x = pm ? pm[1] : first;
    const t = pm ? Number(pm[2]) / 100 : 0.5;
    const A = hexToLab(hexOf(x, theme));
    const B = hexToLab(hexOf(second, theme));
    return labToHex([A[0] * t + B[0] * (1 - t), A[1] * t + B[1] * (1 - t), A[2] * t + B[2] * (1 - t)]);
  }
  return PALETTE[theme].ink;
}

/** [r, g, b] 0–255 for canvas pixel maths. */
export function rgbOf(color: string, theme: Theme = currentTheme()): [number, number, number] {
  const n = parseInt(hexOf(color, theme).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** rgba() string for canvas strokes/fills with opacity. */
export function rgbaOf(color: string, alpha: number, theme: Theme = currentTheme()) {
  const [r, g, b] = rgbOf(color, theme);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** WCAG relative luminance of any colour in a theme. */
export function luminanceOf(color: string, theme: Theme = currentTheme()) {
  const [r, g, b] = rgbOf(color, theme).map((x) => lin(x / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Whichever of ink or background reads better on `fill` (both are tokens, so it themes itself). */
export function readableOn(fill: string, theme: Theme = "light") {
  const lf = luminanceOf(fill, theme);
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return ratio(luminanceOf(C.ink, theme), lf) >= ratio(luminanceOf(C.bg, theme), lf) ? C.ink : C.bg;
}
