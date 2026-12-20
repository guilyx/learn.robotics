"use client";

import { useContext, type ReactNode } from "react";
import { LessonContext, StepContext } from "./context";

/**
 * One screen of a lesson. Inserted by remark-lesson (authors write `---`).
 * Steps stay mounted after first visit so going back keeps their state;
 * hidden steps use display:none, which also replays the enter animation.
 */
export function Step({ index, children }: { index: string | number; children: ReactNode }) {
  const lesson = useContext(LessonContext);
  const i = Number(index);

  // Outside a player (shouldn't happen) just render everything.
  if (!lesson) return <section className="prose-lesson">{children}</section>;

  const active = lesson.current === i;
  if (!active && !lesson.visited.has(i)) return null;

  return (
    <StepContext.Provider value={i}>
      <section
        hidden={!active}
        aria-hidden={!active}
        data-step={i}
        className={
          "prose-lesson " + (lesson.direction === 1 ? "animate-step-in" : "animate-step-back")
        }
      >
        {children}
      </section>
    </StepContext.Provider>
  );
}
