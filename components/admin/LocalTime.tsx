"use client";

import { useEffect, useState } from "react";

const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...opts }).format(
    d,
  );

/**
 * A moment in the viewer's own time zone. The server (and the first client render) show UTC,
 * so hydration matches; the browser then swaps in local time.
 */
export function LocalTime({ iso, zone = true }: { iso: string; zone?: boolean }) {
  const [text, setText] = useState(() => `${fmt(new Date(iso), { timeZone: "UTC" })} UTC`);
  useEffect(() => {
    setText(fmt(new Date(iso), zone ? { timeZoneName: "short" } : {}));
  }, [iso, zone]);
  return <time dateTime={iso}>{text}</time>;
}
