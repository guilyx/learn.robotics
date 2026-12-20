"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef } from "react";

/**
 * Lesson + step contexts.
 *
 * A "gate" is anything inside a step that must be done before Continue
 * unlocks (answer a quiz, pass a code challenge, make a prediction).
 * Components call useGate(); outside a lesson (e.g. the playground) it's a no-op.
 */

export interface LessonCtx {
  lessonId: string;
  current: number;
  total: number;
  direction: 1 | -1;
  visited: Set<number>;
  go: (step: number) => void;
  next: () => void;
  back: () => void;
  registerGate: (step: number, id: string, label: string) => void;
  unregisterGate: (step: number, id: string) => void;
  passGate: (step: number, id: string) => void;
}

export const LessonContext = createContext<LessonCtx | null>(null);
export const StepContext = createContext<number | null>(null);

export function useLesson() {
  return useContext(LessonContext);
}

export function useStepIndex() {
  return useContext(StepContext);
}

/** True when the calling component's step is the one on screen (or there's no lesson). */
export function useIsActiveStep() {
  const lesson = useContext(LessonContext);
  const step = useContext(StepContext);
  if (!lesson || step === null) return true;
  return lesson.current === step;
}

/**
 * Block "Continue" until `pass()` is called.
 * @param label what the learner needs to do, shown next to the disabled button.
 */
export function useGate(label = "Finish the activity to continue") {
  const lesson = useContext(LessonContext);
  const step = useContext(StepContext);
  const id = useId();
  const passed = useRef(false);
  const ctx = useRef(lesson);
  ctx.current = lesson;

  useEffect(() => {
    const l = ctx.current;
    if (!l || step === null || passed.current) return;
    l.registerGate(step, id, label);
    return () => l.unregisterGate(step, id);
  }, [step, id, label]);

  const pass = useCallback(() => {
    passed.current = true;
    if (ctx.current && step !== null) ctx.current.passGate(step, id);
  }, [step, id]);

  return { pass, inLesson: !!lesson && step !== null };
}
