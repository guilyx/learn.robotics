import type { Level } from "@/content/curriculum";

/** Icons for the three levels / lenses: half-moon (intuition), gear (mechanics), ∂ (maths). */
export function LevelIcon({ level, className = "size-4" }: { level: Level; className?: string }) {
  if (level === "explorer")
    return (
      <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
        <circle cx="8" cy="8" r="5.5" />
        <path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" stroke="none" />
      </svg>
    );
  if (level === "builder")
    return (
      <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden>
        <circle cx="8" cy="8" r="2.2" />
        <path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6l1.4 1.4M11 11l1.4 1.4M3.6 12.4L5 11M11 5l1.4-1.4" />
      </svg>
    );
  return (
    <span className="display text-[1.15em] leading-none italic" aria-hidden>
      ∂
    </span>
  );
}
