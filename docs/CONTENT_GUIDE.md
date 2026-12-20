# Writing lessons for learn.robotics

This is the contract for lesson content. Chapter 1 (`content/chapters/sense-think-act/`) is the reference: when in doubt, copy what it does.

## The shape of a chapter

Every chapter follows four beats:

1. **Concept** – one idea at a time, in plain words.
2. **Explore** – an interactive visual (usually a small simulation) the learner drags, slides or toggles until it clicks.
3. **Practice** – quick checks (`<Quiz>`, `<Predict>`) and small Python exercises.
4. **Build** – the chapter ends with a project (`project.mdx`) made of milestones with tested exercises.

Lessons are listed in `content/curriculum.ts`. Each lesson is one file: `content/chapters/<chapter-slug>/<lesson-slug>.mdx`. Don't rename slugs.

## The shape of a lesson

A lesson is a series of **steps**, shown one screen at a time. Separate steps with `---` on its own line, with a blank line above and below.

- 5–8 steps per lesson. A step should fit on about one phone screen, plus a visual.
- Each step starts with `## Heading`. Put exactly one word or short phrase in `*italics*`: it renders as an orange serif accent. Example: `## Acting *blind*`.
- Every lesson has at least one interactive visual, at least one `<Quiz>` or `<Predict>`, and ends with a `<Recap>`.
- Most lessons from chapter 2 onward should include at least one runnable Python cell.
- Last line of a lesson: one sentence pointing at what's next.

## Three levels, one lesson

Learners pick a level: **Explorer** (new to robots), **Builder** (has tinkered: some code, maybe an Arduino), **Researcher** (knows a lot). We don't write three lessons. The main text is written so an Explorer can follow it, and depth lives in three collapsible "lenses":

| Component | Who sees it open | Use it for |
| --- | --- | --- |
| `<Analogy title="…">` | Explorer | An everyday comparison. |
| `<UnderTheHood title="…">` | Builder, Researcher | How it actually works: code, procedure, real numbers. |
| `<DeepDive title="…">` | Researcher | Maths, derivations, edge cases, history, links to papers. |

Everyone can open any lens. Aim for at least one `<UnderTheHood>` and one `<DeepDive>` per lesson. The main text must make sense without opening any of them.

## Writing style

Write like a good teacher talking to one person. Plain, concrete, short.

- Short sentences. Second person ("you"). Active voice.
- Concrete before abstract: show the example, then name the idea.
- Introduce one new term at a time and define it the first time, in bold.
- No filler or hype. Don't write "Let's dive in", "In this lesson we will…", "It's important to note", "delve", "crucial", "game-changer", "revolutionary", "unlock", "harness", "journey" (in prose), "simply", "just" (when it hides difficulty), "obviously".
- Don't stack em-dashes. Prefer full stops.
- British spelling (colour, behaviour, metre, centre, recognise, neighbour), to match the rest of the course. Exception: write **localization** (and Monte Carlo localization) the way the field writes it.
- SI units, written with a space: `2 m`, `0.5 s`, `30°`, `1.2 m/s`. Angles in degrees in prose, radians in code (say so when it matters).
- Numbers you state must be true. If you say "about 87%", run the code and check.
- No emojis in prose.
- Be accurate. If something is a simplification, say so in one clause, and put the precise version in a `<DeepDive>`.

## MDX components

Everything below is available in any lesson without importing.

### Explanation

```mdx
<KeyIdea>The one sentence to remember. *Italic* text becomes the orange accent.</KeyIdea>

<Callout kind="tip">…</Callout>   kind: note | tip | warn | try   (optional title="…")

<Analogy title="…">…</Analogy>
<UnderTheHood title="…">…</UnderTheHood>
<DeepDive title="…">…</DeepDive>

<Reveal label="Show the answer">Hidden until tapped.</Reveal>
<Term def="A short definition shown on tap.">word</Term>
<Recap>

- bullet
- bullet

</Recap>
```

Markdown works inside components as long as there is a blank line after the opening tag and before the closing tag.

### Practice (these block "Continue" until done)

```mdx
<Quiz
  question="Plain-string question. `code` in backticks works."
  options={["A", "B", "C"]}
  answer={1}
  feedback={["Why A is wrong", null, "Why C is wrong"]}
  explain="Shown once answered."
/>

<Predict
  question="Guess before you see it: what's the accuracy with k = 1 on the training data?"
  min={0} max={100} step={1} unit="%"
  answer={100}
  explain="Every training point is its own nearest neighbour."
/>
```

Quizzes reveal the answer after two wrong picks, so nobody gets stuck. Use `feedback` to explain each wrong option: wrong answers are where learning happens.

### Maths

Inline `$x^2$` and display `$$ … $$` (KaTeX). Keep maths out of the main text for Explorer-level ideas; put it in `<UnderTheHood>` or `<DeepDive>`. Where a formula is central (e.g. MSE), show it in the main text **and** say it in words.

### Python

Python runs in the browser (Pyodide: Python 3.14, `numpy` and `matplotlib` available, no network, no files, no `input()`). All cells in one lesson share variables, like a notebook.

````mdx
```python run title="Optional title"
print("a runnable, editable example")
```

```python run autorun
# runs by itself when the step opens. Good for plots.
```

```python setup
# hidden. Runs once before any cell in the lesson. Put datasets and helpers here.
```

```python exercise title="mse(y, y_hat)" hint="One-line hint shown on request."
def mse(y, y_hat):
    # starter code. Leave the body as ... or a TODO.
    ...
```

```python tests
assert mse([1, 2], [1, 4]) == 2.0, "Message shown to the learner when this fails"
```

```python solution
def mse(y, y_hat):
    return sum((a - b) ** 2 for a, b in zip(y, y_hat)) / len(y)
```
````

Rules:

- `tests` and `solution` must come right after their `exercise`, in that order.
- No backticks inside an exercise's `hint="…"` or `title="…"`: they end the fence's info string and the cell stops being parsed as code (you get a confusing "Unexpected character `=`" compile error). Write code in hints as plain text.
- Every exercise has tests **and** a solution. Every assert has a friendly message that says what was expected.
- Learners can reveal the solution after two failed tries; passing or revealing unlocks Continue.
- Keep cells fast (under ~2 seconds in a browser). Seed any randomness (`np.random.default_rng(0)`, `random.Random(7)`).
- Plain fenced ```` ```python ```` (no mode) is a static, highlighted block.
- matplotlib figures are captured automatically and styled to match the site. Call `plt.show()` or just leave the figure open.
- No `matplotlib.animation`, no interactive widgets. Show motion as a plotted trajectory or a few overlaid snapshots.
- Simulations step through time with a fixed `dt` (chapter 1 introduces this). Name things the way the course does: `x, y, theta` for a pose, `dt` for the time step, `v` and `omega` for linear and angular speed.

### Projects

`project.mdx` uses the same format plus:

```mdx
<Brief goal="One sentence: what you'll build." time="25 min" skills={["NumPy", "Gradient descent"]}>

Two or three sentences of context: the scenario and the rules.

</Brief>

<Milestone n={1} title="Meet the data" />

<Stretch>

- optional extensions

</Stretch>
```

A project has 4–7 milestones, one per step. Most milestones contain one `exercise` with tests and a solution, sometimes followed by a `run` cell that uses it. End with a "You built …" step containing a `<Recap>` and a `<Stretch>`.

## Interactive visuals

Visuals are React components in `components/viz/<chapter-slug>/`, exported from that folder's `index.ts` (`export const viz = { MyViz }`). Anything exported there is usable by name in that chapter's MDX.

Build them from the kit in `components/viz/kit`:

- `<VizFrame title hint readouts controls caption>` wraps every visual.
- `<Slider>`, `<Segmented>`, `<VizButton>` for controls. `<Readout>` for live numbers. `<Legend>`.
- `<Axes>`, `scaleLinear`, `ticks` for plots. `useSvgDrag` for draggable SVG handles (mouse + touch). `useAnimationFrame`, `useInView`, `usePrefersReducedMotion` for animation.
- Seeded randomness from `lib/data.ts` (`rng`, `gaussian`, `noiseSource`). 2D robotics helpers in `lib/sim.ts`.
- `motion/react` is available for layout and spring animations.

Conventions:

- **Colour has meaning** across the whole course (`lib/palette.ts`, use `C.*`, never ad-hoc hex, white or black). See `docs/BRAND.md`.
  `C.signal` orange = **the robot**: its pose, plan, command, its estimate · `C.a` blue = **the world**: measurements, sensor readings, targets, ground-truth data · `C.b` crimson = **error**, obstacles, collisions, cost · `C.grad` yellow = **motion**: velocity, direction of change, gradients · `C.violet` = hidden state, uncertainty · `C.good` / `C.bad` = right / wrong · `C.axisX` / `C.axisY` = frame axes (red / green, always labelled x / y).
  The true state of the world (where the robot *really* is) is drawn in ink (`C.ink`); what the robot *thinks* is orange. Lines: `C.line` (grids), `C.lineStrong` (axes). Text: `C.ink`, `C.ink2`, `C.ink3`. Point outlines: `C.surface`. Yellow `C.grad` is for strokes and fills only; for yellow **text** use `C.gradInk` / `text-grad-ink`.
- **Draw robots the same way everywhere** with the kit's robotics parts (`components/viz/kit/robotics.tsx`): `<RobotGlyph>` (ink disc with wheels and a heading tick; `variant="estimate"` is an orange ring), `<FrameAxes>` (red x / green y arrows), `<Arrow>`, `<Obstacle>` + `<HatchDefs>` (hatched like a section drawing), `<Label>` (text with a paper halo), `worldRect`.
- **World coordinates** are metres with y up. Build `scaleLinear` scales and flip y (`scaleLinear([0, 10], [H - pad, pad])`). Angles are radians counter-clockwise from +x; `RobotGlyph`/`FrameAxes` take world angles and flip them for you.
- Shared maths in `lib/sim.ts`: `wrapAngle`, `rotate`, `toWorld`, `toRobot`, `rectSegments`, `castRay` (laser/range sensors), `inRect`, `rad`, `deg`. Seeded noise in `lib/data.ts`: `rng`, `gaussian`, `noiseSource(seed)` (`.normal(sigma)`, `.uniform(lo, hi)`).
- Simulations: step physics with a fixed `dt` inside `useAnimationFrame` (accumulate real time, step in fixed slices), so results don't depend on frame rate. Offer Play/Pause and Reset (`<VizButton>`). Start paused or in a calm state if the motion would distract from the text.
- Keep `setState` updater functions pure (`setT((t) => t + dt)` is fine). React runs updaters twice in development, so a simulation advanced inside an updater (mutating a ref or an object) moves twice or not at all. Keep simulation state in a `useRef`, step it in the animation callback, and call `setState` only to trigger a render.
- The theme is light (paper). Don't rely on glows or white overlays; tint with `mix()` instead.
- Tiled cells (heatmaps, region shading, pixel grids): use opaque fills from `mix(colour, alpha)` in `lib/palette.ts` with `shapeRendering="crispEdges"`, not `opacity`. Overlapping translucent rects show grid seams.
- SVG with a `viewBox` about 560 wide and `className="w-full"`, so it scales to phones. Canvas only when you need thousands of cells; size it with `useWidth` and devicePixelRatio.
- Every visual must work with touch. Use `useSvgDrag` or pointer events, never mouse-only events.
- Deterministic: the same seed every time, so the text can say "the reading that spikes at 3 s".
- Respect reduced motion. Pause continuous animations when off screen (`useInView`).
- Props from MDX arrive as numbers when written `prop={3}` and as strings when written `prop="3"`. Coerce with `Number()` if in doubt.
- Mark the component file `"use client"`. Don't import Node modules.
- Visuals render on the server first. Don't touch `window`/`document` during render; use effects.
- Give the `<svg>` a `role="img"` and an `aria-label`.

## Checking your work

```bash
npx tsc --noEmit
npm run check:content -- <chapter-slug>
```

`check:content` compiles each lesson, renders every step with the real components, and runs the lesson's Python (setup, run cells, then each exercise's solution followed by its tests) with local Python. A lesson isn't done until it passes.
