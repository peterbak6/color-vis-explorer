# Architecture

```
src/
  core/                 pure, dependency-free, tested with node --test (core.test.ts)
    color.ts            sRGB ↔ XYZ (D65) ↔ CIELAB / LCh, OKLab, HSL, CIEDE2000, gamut test, maxChroma(L, h), chroma-only clipping
    extract.ts          seeded PRNG (mulberry32), k-means++ in OKLab, dominantColors(rgba, k)
    palette.ts          the method: anchors → plan → path → equal-ΔE sampling → checks; asGiven()
    spaces.ts           six-space interpolation for the explorer
  ui/
    Charts.tsx          PaletteStrip, MiniStrip, LProfile, SideView (draggable endpoints), Wheel, Sparkline
    SpaceExplorer.tsx   collapsible comparison table
  presets.ts            source palettes (fishualize Salmo salar)
  App.tsx               state, source loading (preset / image / hex), panel, layout
```

## The method (`palette.ts`)
1. **Anchors** — `describeAnchors` adds CIELAB / LCh; neutrals (C* < 10) are proposed off. Hero proposal: largest share × C*.
2. **Plan** — anchors darker than the hero form the dark side, lighter ones the light side. On each side the outermost anchor is the end; inner anchors are kept only if their hue lies between the hero's and the end's hue, in order (the salmon's olive is dropped this way).
   - Light end: the lightest anchor itself if L* ≥ 85, otherwise an added end at L* 93 in its hue, chroma ≤ 90 % of the gamut maximum.
   - Dark end: the darkest anchor itself if L* ≤ 35, otherwise the gamut rule — the lowest L* in [20, 35] where the hue can still hold C* 60 — with C* = 0.7 × the anchor's chroma (≤ 90 % of the gamut maximum).
   - User endpoints override the proposal; `constrainDark/Light` keep them in gamut and on the correct side of the hero.
3. **Path** — two Bezier curves in CIELAB (De Casteljau): dark end → inner anchors → hero, hero → inner anchors → light end. Two control points = a straight line.
4. **Sampling** — each segment is sampled densely (600 points) and its CIEDE2000 arc length accumulated. The hero lands at step `round((n − 1) · S_dark / (S_dark + S_light)) + 1` unless fixed; each segment is then sampled at equal arc length.
5. **Gamut mapping** — samples outside sRGB keep L* and h and lose chroma (never RGB clamping, which shifts lightness).
6. **Checks** — monotone L*, spread = max ÷ min ΔE2000 (≤ 1.2), L* span (≥ 50), clipped steps.

Thresholds live in `RULES` (one place). The test suite reproduces the lecture's salmon *version 4* (prototype dark end LCh 30/50/35) within ΔE2000 1.2 per step.

## Rules of thumb
- **Pure first.** Colour logic lives in `core/` with tests; components only wire it up.
- **One RULES object.** Every proposed threshold is named there and documented in DESIGN.md.
- **Deterministic.** No `Math.random`: k-means uses the seeded PRNG.
