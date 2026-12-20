/**
 * The learn.robotics curriculum.
 *
 * This file is the single source of truth for what exists, in what order,
 * and who it's for. Lesson bodies live in content/chapters/<chapter>/<lesson>.mdx.
 * Every chapter ends with a project (slug: "project").
 */

import { LEVEL_COLOR } from "@/lib/palette";

export type Level = "explorer" | "builder" | "researcher";

export const LEVEL_ORDER: Level[] = ["explorer", "builder", "researcher"];

export const LEVELS: Record<
  Level,
  { label: string; tagline: string; blurb: string; lens: string; start: string; color: string }
> = {
  explorer: {
    label: "Explorer",
    tagline: "New to robots",
    blurb: "You think robots are fascinating and want to know how they actually work. No maths or code needed to start.",
    lens: "Intuition first. Analogies open, heavy maths tucked away.",
    start: "sense-think-act",
    color: LEVEL_COLOR.explorer,
  },
  builder: {
    label: "Builder",
    tagline: "I've tinkered",
    blurb: "You've written some code or wired up an Arduino bot. You want to know what's going on inside.",
    lens: "Mechanics first. Code and how-it-works sections open.",
    start: "kinematics",
    color: LEVEL_COLOR.builder,
  },
  researcher: {
    label: "Researcher",
    tagline: "I know a lot",
    blurb: "You know the words: PID, Kalman, SLAM. You want the maths, the edge cases and to build it from scratch.",
    lens: "Everything open, including derivations and deep dives.",
    start: "feedback-control",
    color: LEVEL_COLOR.researcher,
  },
};

export type LessonKind = "lesson" | "project";

export interface LessonMeta {
  slug: string;
  title: string;
  summary: string;
  minutes: number;
  kind: LessonKind;
}

export interface ChapterMeta {
  slug: string;
  number: number;
  act: 1 | 2 | 3;
  title: string;
  tagline: string;
  summary: string;
  concepts: string[];
  /** Shown to Builders/Researchers so they can skip with a clear conscience. */
  skipIf: string;
  lessons: LessonMeta[];
}

export const ACTS: Record<1 | 2 | 3, { title: string; summary: string }> = {
  1: { title: "Bodies in motion", summary: "The loop at the heart of every robot, the frames it lives in, and how joints become reach." },
  2: { title: "Feedback & uncertainty", summary: "Push against error, see through noisy sensors, and work out where you are." },
  3: { title: "Maps, plans & learning", summary: "Draw the world, find a way through it, and learn what's too hard to write down." },
};

const L = (slug: string, title: string, summary: string, minutes: number): LessonMeta => ({
  slug,
  title,
  summary,
  minutes,
  kind: "lesson",
});
const P = (title: string, summary: string, minutes: number): LessonMeta => ({
  slug: "project",
  title,
  summary,
  minutes,
  kind: "project",
});

export const CHAPTERS: ChapterMeta[] = [
  {
    slug: "sense-think-act",
    number: 1,
    act: 1,
    title: "Sense, think, act",
    tagline: "What makes a machine a robot.",
    summary:
      "A robot measures the world, decides what to do and does it, many times a second. You'll meet that loop, describe a robot with a handful of numbers and simulate one moving.",
    concepts: ["The sense–think–act loop", "Open vs. closed loop", "State", "Time steps"],
    skipIf: "you can explain closed-loop control, what a robot's state is and how a simulation steps through time.",
    lessons: [
      L("what-is-a-robot", "What is a robot?", "Sense, think, act, repeat. The loop that makes a machine a robot.", 6),
      L("open-and-closed-loop", "Open vs. closed loop", "Why acting blind fails, and how measuring fixes it.", 7),
      L("state", "A robot's state", "The handful of numbers that describe a robot right now.", 7),
      L("time-steps", "Simulating in steps", "Move the world forward a sliver of time at a time.", 8),
      P("Project: Park at the wall", "Simulate a robot and stop it at a wall using a noisy range sensor.", 20),
    ],
  },
  {
    slug: "frames",
    number: 2,
    act: 1,
    title: "Frames & transforms",
    tagline: "Every position is relative to something.",
    summary:
      "\"Two metres ahead\" means nothing until you say ahead of what. Learn to describe positions in different frames, rotate between them and chain them together.",
    concepts: ["Coordinate frames", "Rotation matrices", "Homogeneous transforms", "Transform chains"],
    skipIf: "you can build a 2D homogeneous transform, invert it and chain several.",
    lessons: [
      L("coordinate-frames", "Where is here?", "Positions only mean something relative to a frame.", 6),
      L("rotations", "Turning frames", "Rotation as a small matrix that spins every point.", 8),
      L("transforms", "Rotate, then shift", "One matrix that moves points between frames.", 8),
      L("chaining-frames", "Chains of frames", "World to robot to sensor, by multiplying matrices.", 8),
      P("Project: Lidar to world", "Turn raw sensor hits into points on a world map.", 25),
    ],
  },
  {
    slug: "kinematics",
    number: 3,
    act: 1,
    title: "Forward kinematics",
    tagline: "From joint angles to where the hand is.",
    summary:
      "Arms are chains of links and joints; wheeled robots turn wheel speeds into motion. Given the joints, work out exactly where the robot ends up.",
    concepts: ["Joints & links", "Degrees of freedom", "Workspace", "Differential drive", "Odometry"],
    skipIf: "you can write forward kinematics for a planar arm and a differential-drive robot.",
    lessons: [
      L("joints-and-links", "Joints and links", "Bones and hinges: how robot bodies are built.", 6),
      L("forward-kinematics", "Where is the hand?", "Chain the joints to find the end of the arm.", 8),
      L("workspace", "What can it reach?", "The workspace, joint limits and awkward poses.", 7),
      L("wheeled-robots", "Wheels, not legs", "Two wheel speeds become a curve on the floor.", 8),
      P("Project: Dead reckoning", "Turn wheel encoder ticks into a path, and watch it drift.", 25),
    ],
  },
  {
    slug: "inverse-kinematics",
    number: 4,
    act: 1,
    title: "Inverse kinematics",
    tagline: "From where the hand should be to joint angles.",
    summary:
      "Going backwards is harder: there may be two answers, or none. Solve a two-link arm with geometry, then learn the iterative trick that works for any arm.",
    concepts: ["The inverse problem", "Elbow up / down", "The Jacobian", "Iterative IK", "Singularities"],
    skipIf: "you can solve 2-link IK analytically and implement Jacobian-based IK.",
    lessons: [
      L("the-inverse-problem", "Running it backwards", "Two answers, one answer or none at all.", 7),
      L("analytic-ik", "Solving with triangles", "The law of cosines finds the joint angles.", 8),
      L("jacobian", "The Jacobian", "How small joint moves become small hand moves.", 9),
      L("iterative-ik", "Reach by small steps", "Nudge every joint towards the target, repeat.", 8),
      P("Project: Draw with an arm", "Write an IK solver and make a 3-link arm trace a shape.", 30),
    ],
  },
  {
    slug: "feedback-control",
    number: 5,
    act: 2,
    title: "Feedback control",
    tagline: "Measure the error, push against it.",
    summary:
      "Every robot that holds a position, a speed or a heading runs a controller. Build up PID one letter at a time and learn to tune it.",
    concepts: ["On-off control", "Proportional", "Integral & derivative", "Step response", "Tuning"],
    skipIf: "you can implement PID, explain each term and tune it from a step response.",
    lessons: [
      L("on-off-control", "On or off", "The simplest controller, and why it shakes.", 6),
      L("proportional-control", "Push harder when further", "Proportional control and the gap it leaves.", 8),
      L("integral-and-derivative", "Memory and foresight", "The I fixes the gap; the D calms the overshoot.", 9),
      L("tuning", "Tuning a controller", "Read a step response and pick the gains.", 8),
      P("Project: Hover a drone", "Write a PID altitude controller that fights gravity.", 25),
    ],
  },
  {
    slug: "state-estimation",
    number: 6,
    act: 2,
    title: "Noise & the Kalman filter",
    tagline: "Every sensor lies a little.",
    summary:
      "Sensors are noisy, biased and slow. Smooth them, fuse them, and meet the Kalman filter: the best guess from a model and a measurement.",
    concepts: ["Noise & bias", "Filtering", "Sensor fusion", "Predict & update", "Kalman gain"],
    skipIf: "you can derive and implement a linear Kalman filter.",
    lessons: [
      L("noisy-sensors", "Noisy sensors", "Noise, bias and the bell curve.", 7),
      L("filtering-noise", "Smoothing the signal", "Averages and filters, and the lag they cost.", 7),
      L("fusing-sensors", "Two sensors beat one", "Weight each sensor by how much you trust it.", 8),
      L("kalman-filter", "The Kalman filter", "Predict, measure, blend. Repeat.", 9),
      P("Project: Track a cart", "Write a Kalman filter that tracks position and speed.", 30),
    ],
  },
  {
    slug: "localization",
    number: 7,
    act: 2,
    title: "Localization",
    tagline: "Where am I?",
    summary:
      "A robot rarely knows exactly where it is. Keep a belief over every place it could be, sharpen it with each sensor reading and blur it with each move.",
    concepts: ["Belief", "Bayes filter", "Motion & sensor models", "Particle filters", "Resampling"],
    skipIf: "you can implement a histogram filter and a particle filter.",
    lessons: [
      L("belief", "Belief, not certainty", "Spread your bets across every place you could be.", 7),
      L("bayes-filter", "Move and sense", "Moving blurs the belief, sensing sharpens it.", 9),
      L("particle-filter", "A cloud of guesses", "Thousands of guesses, weighted and resampled.", 9),
      P("Project: Monte Carlo localization", "Localize a robot in 2D with a particle filter.", 30),
    ],
  },
  {
    slug: "mapping",
    number: 8,
    act: 3,
    title: "Mapping",
    tagline: "Drawing the world from what you see.",
    summary:
      "Sweep a laser, turn the hits into a grid of free and occupied cells, and see why mapping and localizing at the same time is so hard.",
    concepts: ["Lidar", "Ray casting", "Occupancy grids", "Log-odds", "SLAM"],
    skipIf: "you can build an occupancy grid with log-odds updates and explain loop closure.",
    lessons: [
      L("lidar", "Seeing with lasers", "Range sensors and the rays they cast.", 7),
      L("occupancy-grids", "Occupancy grids", "Cells that are free, full or unknown.", 9),
      L("slam", "Mapping while lost", "SLAM, drift and closing the loop.", 8),
      P("Project: Map a room", "Build an occupancy grid from lidar scans.", 30),
    ],
  },
  {
    slug: "path-planning",
    number: 9,
    act: 3,
    title: "Path planning",
    tagline: "Finding a way from here to there.",
    summary:
      "Turn a map into a graph and search it. Start with breadth-first search, add costs, add a sense of direction with A*, then plan in open space with random trees.",
    concepts: ["Graphs", "Breadth-first search", "Dijkstra", "A*", "RRT"],
    skipIf: "you can implement A* with an admissible heuristic and explain RRT.",
    lessons: [
      L("maps-as-graphs", "Maps as graphs", "Cells and neighbours, searched in rings.", 7),
      L("dijkstra", "Cheapest first", "Dijkstra's algorithm and the cost of a path.", 8),
      L("a-star", "Head for the goal", "A* adds a hunch about which way to go.", 8),
      L("sampling-planners", "Random trees", "RRT grows a tree through open space.", 8),
      P("Project: Warehouse route planner", "Write A* and plan routes through a warehouse.", 30),
    ],
  },
  {
    slug: "robot-learning",
    number: 10,
    act: 3,
    title: "Robots that learn",
    tagline: "When the rules are too hard to write.",
    summary:
      "Some skills are easier to learn than to program. Learn from rewards, learn from demonstrations, and see how today's robot foundation models are trained.",
    concepts: ["Rewards & policies", "Q-learning", "Imitation learning", "Sim-to-real", "Foundation models"],
    skipIf: "you can implement tabular Q-learning and explain behaviour cloning and its failure modes.",
    lessons: [
      L("learning-by-reward", "Learning by trial", "States, actions, rewards and a policy.", 7),
      L("q-learning", "Q-learning", "A table of how good each move is, learned by trying.", 9),
      L("learning-from-demos", "Learning from demos", "Copy an expert, and what goes wrong.", 8),
      L("foundation-models", "Robot foundation models", "Simulation, scale and models that see, read and act.", 8),
      P("Project: Teach a robot to navigate", "Train a Q-learning agent to cross a gridworld.", 30),
    ],
  },
];

/* ───────────────────────── helpers ───────────────────────── */

export const lessonId = (chapter: string, lesson: string) => `${chapter}/${lesson}`;

export function getChapter(slug: string) {
  return CHAPTERS.find((c) => c.slug === slug);
}

export function getLesson(chapterSlug: string, lessonSlug: string) {
  const chapter = getChapter(chapterSlug);
  const lesson = chapter?.lessons.find((l) => l.slug === lessonSlug);
  if (!chapter || !lesson) return undefined;
  return { chapter, lesson, index: chapter.lessons.indexOf(lesson) };
}

/** Flat, ordered list of every lesson in the course. */
export const ALL_LESSONS = CHAPTERS.flatMap((chapter) =>
  chapter.lessons.map((lesson) => ({ chapter, lesson, id: lessonId(chapter.slug, lesson.slug) })),
);

export function neighbours(chapterSlug: string, lessonSlug: string) {
  const id = lessonId(chapterSlug, lessonSlug);
  const i = ALL_LESSONS.findIndex((l) => l.id === id);
  return { prev: i > 0 ? ALL_LESSONS[i - 1] : undefined, next: ALL_LESSONS[i + 1] };
}

export const TOTAL_MINUTES = ALL_LESSONS.reduce((s, l) => s + l.lesson.minutes, 0);
