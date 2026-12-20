# learn.robotics brand: "Blueprint"

learn.robotics is drawn like an engineering drawing. Cool drafting paper, graphite ink with a blueprint cast, a faint blue grid, and one safety orange for the robot. It's the sibling of learn.ai's "Chart": same type, same layout, same engine, a different sheet of paper.

## The mark

A two-link arm whose hand, the orange dot, has reached its target. That's the picture behind the whole course: sense where you are, work out the move, act, repeat until you're there. On the site the arm swings in and settles like a well-tuned controller (each joint is an under-damped second-order response, the same curve learners tune in chapter 5). The favicon is the same arm in paper white on a graphite tile.

Geometry lives in one place, `components/brand/mark.ts`, and is shared by the React logo, the share image and the favicon.

Wordmark: `learn.robotics` in Geist semibold, with the dot in orange.

## Type

- **Geist** for everything you read.
- **Instrument Serif, italic** for one accent word per heading, in orange. Example: "Understand robots by *building* them."
- **Geist Mono** for numbers, code and readouts.

## Colour

All colours are defined once, in OKLCH, in `scripts/palette.ts`, for two themes: **Whiteprint** (light) and **Blueprint** (dark). `npm run palette` turns them into hex for JavaScript (`lib/palette.generated.ts`) and Tailwind tokens (`app/palette.css`). It also sets the Python plot style and the favicon, and refuses to write if any check fails.

The names are a small joke for engineers: a whiteprint (diazo print) is the dark-lines-on-white copy that replaced the blueprint.

### Surfaces and ink

| Token | Hex | Role |
| --- | --- | --- |
| `bg` | `#f2f6f9` | Page: cool drafting paper |
| `surface` | `#fafcfe` | Cards, visuals |
| `surface2` / `surface3` | `#e9eff3` / `#dee6ec` | Insets, chips |
| `line` / `lineStrong` | `#d3dbe2` / `#b3bec7` | Hairlines / axes and borders |
| `ink` | `#172232` | Headings, body text (graphite) |
| `ink2` / `ink3` | `#465161` / `#626b79` | Secondary text / captions |

### Brand and meaning

Colour always means the same thing, in every visual of every chapter.

| Token | Hex | Meaning |
| --- | --- | --- |
| `signal` | `#c44800` | The brand. **The robot**: its pose, its plan, its command, its best estimate. Buttons and accents. |
| `a` | `#166daf` | **The world**: measurements, sensor readings, targets, ground-truth data. |
| `b` | `#a31257` | **Error**: tracking error, obstacles, collisions, cost. |
| `grad` | `#d69c03` | **Motion**: velocity, direction of change, gradients (graphics only). |
| `violet` | `#6b3ca8` | Hidden state, uncertainty, deep dives. |
| `good` / `bad` | `#037a69` / `#c52b30` | Right / wrong (always paired with ✓ / ✗). |
| `axisX` / `axisY` / `axisZ` | red / teal / blue | Frame axes, the red-green-blue = x-y-z convention every robotics tool uses. Always labelled too. |

Levels: Explorer (yellow-brown), Builder (blue), Researcher (violet).

### Blueprint (dark mode)

The same drawing as a classic blueprint: deep cyanotype blue paper and chalk-white lines. Token names and meanings don't change; only values do.

| Token | Hex | |
| --- | --- | --- |
| `bg` / `surface` | `#091930` / `#0e213a` | Cyanotype blue |
| `ink` | `#ebf1f6` | Chalk white |
| `signal` | `#fb9344` | Safety orange, lifted |
| `a` / `b` | `#71d0ef` / `#e25d8a` | Sky blue / rose |
| `grad` | `#fad957` | Yellow |

### How it's engineered

- **Perceptual spacing.** Every colour is picked in OKLCH (hue map: paper 240°, ink 258°, orange 42°, blue 248°, crimson 0°, yellow 82°, violet 300°, teal 178°). Chroma is reduced automatically if a colour falls outside sRGB.
- **Contrast.** Body ink is about 15:1 on paper (WCAG AAA). Every text colour is at least 4.5:1 (AA) on the surfaces it's used on, including all eight syntax colours. Yellow is only used for graphics; `gradInk` is its text-safe partner.
- **Colour-blind safe.** The script simulates protanopia, deuteranopia and tritanopia (Machado et al. 2009) and measures the OKLab distance between colours that share a chart. Orange (robot) and crimson (error) sit close in hue, so they're separated by lightness: they stay apart under every simulation.

Run `npm run palette` to see the full report.

## Drawing robots

- The real robot (ground truth) is an ink disc with two wheels and a heading tick (`<RobotGlyph>`). What the robot *believes* is an orange ring (`variant="estimate"`).
- Obstacles are hatched like a section on a technical drawing (`<Obstacle>` + `<HatchDefs>`).
- Frames are red/green arrows labelled x/y (`<FrameAxes>`).
- Laser beams and sensor readings are blue.

## Texture and motion

- A very faint paper grain sits over every page.
- An engineering-paper grid (fine lines, a heavier line every fifth) sits behind heroes and visuals.
- Motion is calm and physical: steps slide in, the logo arm settles, the hero robot drives and localizes live. Everything respects reduced-motion settings.
