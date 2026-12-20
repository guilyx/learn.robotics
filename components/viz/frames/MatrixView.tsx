"use client";

import type { ReactNode } from "react";
import clsx from "clsx";
import { C } from "@/lib/palette";
import { fmt } from "./maths";

/**
 * A small matrix drawn in HTML (so it stays readable on phones), with optional colours per
 * column, per row or per cell. Used to show rotation and transform matrices next to a drawing.
 */
export function MatrixView({
  values,
  colColors,
  rowColors,
  cellColors,
  digits = 2,
  label,
  captions,
  rowDigits,
  rowCaptions,
  className,
}: {
  values: number[][];
  colColors?: (string | undefined)[];
  rowColors?: (string | undefined)[];
  cellColors?: (string | undefined)[][];
  digits?: number;
  label?: ReactNode;
  /** One short caption under each column (e.g. "x axis"). */
  captions?: ({ text: string; color?: string } | null)[];
  /** Decimals per row, overriding `digits` (e.g. 0 for a homogeneous 0, 0, 1 row). */
  rowDigits?: (number | undefined)[];
  /** One short caption to the right of each row. */
  rowCaptions?: ({ text: string; color?: string } | null)[];
  className?: string;
}) {
  const cols = values[0]?.length ?? 0;
  const colorAt = (i: number, j: number) => cellColors?.[i]?.[j] ?? rowColors?.[i] ?? colColors?.[j] ?? C.ink;
  return (
    <div className={clsx("inline-flex items-center gap-2 font-mono text-[13px] tabular-nums sm:text-sm", className)}>
      {label && <span className="whitespace-nowrap text-ink-2">{label}</span>}
      <div className="flex flex-col items-stretch">
        <div className="flex items-stretch">
          <span aria-hidden className="w-1.5 rounded-l-[3px] border-y-[1.5px] border-l-[1.5px] border-ink-3" />
          <div className="grid gap-x-3 px-1.5 py-1" style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}>
            {values.map((row, i) =>
              row.map((v, j) => (
                <span key={`${i}-${j}`} className="min-w-[4.6ch] px-0.5 text-right font-semibold" style={{ color: colorAt(i, j) }}>
                  {fmt(v, rowDigits?.[i] ?? digits)}
                </span>
              )),
            )}
          </div>
          <span aria-hidden className="w-1.5 rounded-r-[3px] border-y-[1.5px] border-r-[1.5px] border-ink-3" />
          {rowCaptions && (
            <div className="grid py-1 pl-2" style={{ gridTemplateRows: `repeat(${values.length}, 1fr)` }}>
              {rowCaptions.map((c, i) => (
                <span key={i} className="flex items-center whitespace-nowrap font-sans text-[11px]" style={{ color: c?.color ?? C.ink3 }}>
                  {c?.text ?? ""}
                </span>
              ))}
            </div>
          )}
        </div>
        {captions && (
          <div className="grid gap-x-3 px-3 pt-0.5" style={{ gridTemplateColumns: `repeat(${cols}, auto)` }}>
            {captions.map((c, j) => (
              <span key={j} className="min-w-[4.6ch] px-0.5 text-center font-sans text-[11px] leading-tight" style={{ color: c?.color ?? C.ink3 }}>
                {c?.text ?? ""}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
