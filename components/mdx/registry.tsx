import type { MDXComponents } from "mdx/types";
import { Step } from "@/components/lesson/Step";
import { CodeCell, CodeChallenge } from "@/components/code/CodeCell";
import { KeyIdea, Callout, Analogy, UnderTheHood, DeepDive, ForLevel, Reveal, Recap, Term } from "./blocks";
import { Quiz, Predict } from "./practice";
import { Brief, Milestone, Stretch } from "./project";

/** Building blocks every lesson can use by name. */
const base = {
  Step,
  CodeCell,
  CodeChallenge,
  KeyIdea,
  Callout,
  Analogy,
  UnderTheHood,
  DeepDive,
  ForLevel,
  Reveal,
  Recap,
  Term,
  Quiz,
  Predict,
  Brief,
  Milestone,
  Stretch,
};

type VizModule = { viz: Record<string, unknown> };

/**
 * Each chapter's visuals, loaded only for that chapter's lessons. A lesson page ships just its
 * own chapter's visuals, and a broken visual in one chapter can't take down the others.
 */
const CHAPTER_VIZ: Record<string, () => Promise<VizModule>> = {
  "sense-think-act": () => import("@/components/viz/sense-think-act"),
  frames: () => import("@/components/viz/frames"),
  kinematics: () => import("@/components/viz/kinematics"),
  "inverse-kinematics": () => import("@/components/viz/inverse-kinematics"),
  "feedback-control": () => import("@/components/viz/feedback-control"),
  "state-estimation": () => import("@/components/viz/state-estimation"),
  localization: () => import("@/components/viz/localization"),
  mapping: () => import("@/components/viz/mapping"),
  perception: () => import("@/components/viz/perception"),
  "path-planning": () => import("@/components/viz/path-planning"),
  navigation: () => import("@/components/viz/navigation"),
  "rolling-robots": () => import("@/components/viz/rolling-robots"),
  manipulators: () => import("@/components/viz/manipulators"),
  "legged-robots": () => import("@/components/viz/legged-robots"),
  "flying-robots": () => import("@/components/viz/flying-robots"),
  "robot-learning": () => import("@/components/viz/robot-learning"),
};

/** Everything a lesson in `chapter` can use by name in its MDX. */
export async function getMdxComponents(chapter: string): Promise<MDXComponents> {
  const load = CHAPTER_VIZ[chapter];
  const viz = load ? (await load()).viz : {};
  return { ...base, ...viz } as unknown as MDXComponents;
}
