# Color Vis Explorer — design

## Principles (shared with Map / Time / Scatterplot Vis Explorer)
- One page. The palette and its measurements dominate; a narrow left panel holds compact controls.
- **The algorithm proposes, the user decides.** Every judgment call (hero, anchors, dark and light end, hero position) starts at a rule-based proposal, can be changed, and can be reset. Nothing is random: the same colors and the same choices always give the same palette.
- Every number shown is measured, not assumed: L*, ΔE2000 between neighbours, the spread, the L* span, gamut clipping.
- Visual language: white, charcoal `#373335`, muted context. Accent **teal `#0B7A75`** instead of the family's orange, so the interface does not compete with the palettes it shows (same accent as the lecture schematics).

## Panel (left)
| Section | Controls | Rules |
|---|---|---|
| Source | Salmon preset · Image · Hex codes | Image: downscaled to ≤ 160 px, k-means in OKLab, k = 3–8, fixed seed; clusters < 1 % (edge pixels) dropped. |
| Anchors | checkbox per color, **hero** button | Neutral colors (C* < 10) start unchecked. The hero is always used. Colors whose hue does not lie between the hero and the end of their side are marked **off-path** and skipped. |
| Palette | steps 3–15; hero position *Computed* / *Fixed* | Computed = from the perceptual length of the two segments. Fixed makes the two sides' step sizes differ. |
| Dark end / Light end | L*, C* (max shown, capped at the sRGB gamut), hue ± 30° | Shown as *proposed* or *adjusted*, with *reset*. Endpoints stay on the correct side of the hero. |

## Views (main card)
- **Palette strip** — swatches with hex and L*, ΔE2000 between neighbours, hero outlined. Hover for L*, C*, h.
- **Lightness L* per step** — generated palette vs. the source *as given* (listed order, interpolated in CIELAB).
- **Side view L* × C*** — sRGB gamut at the dark-end hue (filled) and light-end hue (dashed), the path, the steps, and **draggable dark and light ends** (keyboard: focus + arrow keys, Shift for 5).
- **Top view** — hue × chroma with a reference hue ring.
- **Checks** — L* rises; spread ≤ 1.2; L* span ≥ 50; no gamut clipping (warning only).
- **Export** — hex list, CSS variables, JSON with settings (reproducible).
- **Color-space explorer** (`<details>`, closed by default) — first → hero → last interpolated in six spaces, hero pinned at the same step: continuous strip, n steps, L* sparkline, spread, share outside sRGB.

## Deliberately absent (for now)
Diverging and categorical palettes, color-vision simulation (students use Chrome DevTools → Rendering → *Emulate vision deficiencies*), saving palettes.
