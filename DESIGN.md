# Color Vis Explorer — design

## Principles (shared with Map / Time / Scatterplot Vis Explorer)
- One screen: everything fits the window (no page scroll from 1280×720 up). The palette and two interactive color views dominate; a narrow left panel holds the colors, the checks and the export.
- Undo / redo by stages (buttons top right, ⌘Z / ⇧⌘Z): a whole drag, a run of ± clicks or a color-picker session is one stage, not every pixel.
- **The tool proposes, the user decides.** The dark and light ends and every position start at a rule-based proposal; each can be changed and reset. Nothing is random: the same colors and the same choices always give the same palette.
- **Your colors shape the path; the steps are spaced evenly along it.** A color is a *guide* by default: the path bends through it and the nearest step is reported with its ΔE2000 distance. Pin it (📌) to keep it *exact*: then a step equals it, at some cost in evenness. The ends are always exact. Pasted hex codes are pinned by default, so an existing palette is measured as it is.
- Every number shown is measured: L* per step, ΔE2000 between steps, the spread, the L* span, gamut clipping.
- Sequential palettes only (diverging and categorical are deliberately out of scope).
- Visual language: white, charcoal `#373335`, muted context. Accent **teal `#0B7A75`** instead of the family's orange, so the interface does not compete with the palettes (same accent as the lecture schematics).

## Panel (left)
| Section | Controls | Rules |
|---|---|---|
| Start from | Salmon · Image · Hex codes | Salmon = all five fishualize *Salmo salar* colors, on purpose: two of them break the ramp. Image: downscaled to ≤ 160 px, k-means in OKLab (fixed seed), up to 8 colors shown as chips; the two with the largest share × chroma are added. |
| Colors | one row per stop, sorted dark → light: swatch (click to change — ends too), hex, L*, C*, step (exact) or nearest step + ΔE (guide), warnings, 📌 pin, ✕ to remove; **+ Add color** with a color picker | Ends are dashed rows (step 1 and n): proposed, or your color (picked or dragged), with ↺ back to the proposal. A darkest color with L* ≤ 35 or a lightest with L* ≥ 85 is the end itself. Warnings: *neutral* (C* < 10), *the hue turns back here*, *opposite hue to …: the path goes through grey*, *almost the same lightness as its neighbour*. |
| Checks | the five checks, one line each; a failing one shows why | ΔE means CIEDE2000 throughout the interface. |
| Export | Hex list · CSS · JSON | Enabled only when all five checks are green. JSON includes the colors and settings, so a palette can be reproduced. |

## Main card
- **Steps** — a − / number / + spinner top right, 3–15, next to undo / redo; raised automatically when there are more pinned colors than steps.
- **Palette strip** — compact swatches with hex and L*; ΔE in the gaps; exact colors have a black outline, the step nearest each guide a dashed one; hovering a swatch, a row or a point highlights the same color everywhere.
- **Checks** — L* rises at every step; even steps (spread = largest ÷ smallest ΔE2000 ≤ 1.2); L* span ≥ 50; **hue keeps one direction** (no turn back, no jump > 90° between colored neighbours, which means the path crossed the grey axis; grey ramps pass); inside sRGB (warning only).
- **Top view (hue × chroma)** and **side view (lightness × chroma)**. One point size: black outline = your colors and the ends (drag them; arrow keys when focused), white outline = computed steps; hover enlarges a point and names it. Each of your colors gets its own sRGB gamut slice — at its lightness in the top view, at its hue in the side view — tinted in its own color with one dotted edge; the hovered one stands out. The hue ring is the thick band around the top view.
- **Palette in use** — a smooth surface in small hexagons (uneven steps show as false bands) and noisy regions in large hexagons (like a choropleth map), with a legend.

## Deliberately absent
Diverging and categorical palettes, colour-vision simulation (students use Chrome DevTools → Rendering → *Emulate vision deficiencies*), saving palettes.
