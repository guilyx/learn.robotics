"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

const DEVICES = {
  desktop: { label: "Desktop", width: 680, height: 760 },
  phone: { label: "Phone", width: 375, height: 700 },
} as const;
type Device = keyof typeof DEVICES;

/**
 * An email as an inbox would show it: the subject line and preheader, then the message in a
 * sandboxed iframe at desktop or phone width (scaled down to fit), then the plain-text version.
 */
export function EmailPreview({
  subject,
  preheader,
  html,
  text,
  loading = false,
  error,
}: {
  subject: string;
  preheader?: string;
  html: string;
  text: string;
  loading?: boolean;
  error?: string | null;
}) {
  const [device, setDevice] = useState<Device>("desktop");
  const box = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAvail(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const d = DEVICES[device];
  const scale = avail ? Math.min(1, avail / d.width) : 1;

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Preview width" className="inline-flex gap-1 rounded-full border border-line-strong p-1">
          {(Object.keys(DEVICES) as Device[]).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={device === k}
              onClick={() => setDevice(k)}
              className={clsx("rounded-full px-3 py-1 text-[13px] font-medium transition", device === k ? "bg-ink text-bg" : "text-ink-3 hover:text-ink")}
            >
              {DEVICES[k].label}
            </button>
          ))}
        </div>
        <span className="font-mono text-[11px] text-ink-3" aria-live="polite">
          {loading ? "updating…" : `${d.width}px${scale < 1 ? ` · ${Math.round(scale * 100)}%` : ""}`}
        </span>
      </div>

      {/* inbox row */}
      <div className="mt-3 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-sm">
        <div className="flex items-baseline gap-2">
          <span className="shrink-0 font-semibold text-ink">learn.robotics</span>
          <span className="min-w-0 truncate font-medium text-ink">{subject || <span className="text-ink-3 italic">No subject yet</span>}</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-ink-3">{preheader || "No preheader: inboxes will show the first line of the message."}</p>
      </div>

      <div ref={box} className={clsx("mt-3 transition-opacity", loading && "opacity-60")}>
        {error ? (
          <p role="alert" className="rounded-xl border border-bad/40 bg-bad/8 px-4 py-3 text-sm text-bad">
            <span aria-hidden>✗ </span>
            {error}
          </p>
        ) : (
          <div className="mx-auto overflow-hidden rounded-xl border border-line" style={{ width: d.width * scale, height: d.height * scale }}>
            <iframe
              title={`Email preview, ${d.label.toLowerCase()} width`}
              srcDoc={html}
              sandbox=""
              className="block origin-top-left bg-bg"
              style={{ width: d.width, height: d.height, transform: `scale(${scale})` }}
            />
          </div>
        )}
      </div>

      <details className="group mt-3">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs text-ink-3 select-none hover:text-ink-2">
          <span className="transition group-open:rotate-90" aria-hidden>
            ›
          </span>
          Plain-text version
        </summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded-xl bg-surface-2 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-ink-2">{text}</pre>
      </details>
    </div>
  );
}
