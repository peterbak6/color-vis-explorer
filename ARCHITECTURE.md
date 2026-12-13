# Architecture

```
src/
  core/                 pure, dependency-free, tested with node --test (core.test.ts)
    color.ts            sRGB ↔ XYZ (D65) ↔ CIELAB / LCh, OKLab, HSL, CIEDE2000, gamut test, maxChroma(L, h), chroma-only clipping
    extract.ts          seeded PRNG (mulberry32), k-means++ in OKLab, dominantColors(rgba, k)
    palette.ts          the method: anchors → stops → positions → equal-ΔE sampling → checks
  ui/
    Charts.tsx          PaletteStrip, TopView and SideView (draggable LCh handles), InUse (hexagon demos)
  presets.ts            start colors (fishualize Salmo salar)
  App.tsx               state, sources (preset / image / hex), colors list, steps, export, layout
```

## The method (`palette.ts`)
1. **Stops** — the user's colors sorted by L* (dark → light). Every one of them appears exactly in the palette.
   - Dark end: the darkest color itself if L* ≤ 35, otherwise a proposed end in its hue: the lowest L* in [20, 35] where the hue can still hold C* 60 (and ≥ 8 below the color), C* = 0.7 × the color's chroma, ≤ 90 % of the gamut maximum.
   - Light end: the lightest color itself if L* ≥ 85, otherwise a proposed end at L* 93 in its hue, C* ≤ 90 % of the gamut maximum.
   - With a single color both ends are proposed. User-adjusted ends override the proposal; `constrainEnd` keeps them in gamut and on their side.
2. **Path** — straight lines in CIELAB between consecutive stops; each one's perceptual length is its CIEDE2000 arc length (240 samples).
3. **Sections** — the exact stops (the ends and pinned colors) cut the path into sections. Each section gets a whole number of steps in proportion to its length (`splitSteps`, largest remainder, at least one). n is raised to the number of exact stops if needed. Guide colors are only corners of the path.
4. **Sampling** — inside each section, the steps sit at equal arc length (equal ΔE2000), across guide corners; steps outside sRGB keep L* and h and lose chroma (never RGB clamping, which shifts lightness). Each guide reports its nearest step and the ΔE2000 to it.
5. **Checks and warnings** — monotone L*, spread (≤ 1.2), L* span (≥ 50), clipped steps, and `hueCheck`; per stop: neutral, near-equal lightness, plus the hue problem attached to the nearest stop.
   `hueCheck` reads only steps with C* ≥ 15 (grey has no reliable hue, so Greys passes). It fails when the hue changes direction (changes under 8° ignored) or jumps more than 90° between colored neighbours (the path crossed the grey axis between opposite hues). A long sweep in one direction passes: viridis turns 225°, its largest step is 49°. Tested on Greys, Blues, YlOrRd, viridis, magma, the full salmon set (turns back) and an orange + sky blue pair (jumps).

All thresholds live in `RULES`.

## Rules of thumb
- **Pure first.** Colour logic lives in `core/` with tests; components only wire it up.
- **One RULES object.** Every proposed threshold is named there and documented in DESIGN.md.
- **Deterministic.** No `Math.random`: k-means and the demo noise use the seeded PRNG.
