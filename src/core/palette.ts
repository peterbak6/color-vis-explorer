/**
 * Image-anchored perceptual sequential palettes (see the course methodology document).
 * Pure and deterministic: the same anchors and the same choices always give the same palette.
 *
 *   colors (sorted dark → light) + dark / light ends (gamut rule, or the user's)
 *   → stops → straight segments in CIELAB (the path)
 *   → the exact stops (ends + pinned colors) cut the path into sections; each section gets a whole number of steps
 *     in proportion to its ΔE2000 length → equal-ΔE2000 sampling along each section → chroma-only gamut mapping → checks
 *
 * A guide color only bends the path (the steps stay even, the nearest step is reported);
 * an exact (pinned) color appears in the palette as it is. The ends are always exact.
 */
import {type Vec3, clipToGamut, deltaE2000, hexToLab, hueDiff, labToHex, labToLch, lchToLab, maxChroma} from './color.ts';

export type Anchor = {hex: string; exact?: boolean; share?: number};
export type Endpoint = {L: number; C: number; h: number};
export type Settings = {steps: number; dark: Endpoint | null; light: Endpoint | null};

export const RULES = {
  neutralChroma: 10,      // anchors below this C* carry no reliable hue
  hueChroma: 15,          // the hue check only reads steps with at least this C*
  hueWobble: 8,           // hue changes smaller than this (°) are ignored when looking for a turn back
  hueJump: 90,            // a larger hue change between colored neighbours means the path crossed the grey axis
  darkChromaTarget: 60,   // dark end: lowest L* where the hue can still hold this chroma ...
  darkLRange: [20, 35] as [number, number], // ... clamped to this range
  darkChromaFactor: 0.7,  // dark end chroma relative to the anchor it continues
  darkMaxL: 35,           // a darkest anchor at most this light is the dark end itself
  lightMinL: 85,          // a lightest anchor at least this light is the light end itself
  lightTargetL: 93,       // otherwise a light end is added at this L*
  minGapL: 8,             // added ends stay at least this far from the nearest anchor
  evenSpread: 1.2,        // pass: largest ÷ smallest step
  minSpanL: 50,           // pass: total L* span
};

export type StopKind = 'dark' | 'anchor' | 'light';
export type Stop = {
  kind: StopKind; anchor: number | null;   // index into the anchors array, null for an added end
  lab: Vec3; lch: Vec3; hex: string;
  exact: boolean;                          // a step equals this color (ends, pinned colors) — otherwise a guide
  position: number;                        // step (1-based) that equals it, or for a guide the nearest step
  nearestDE: number;                       // ΔE2000 from the color to that step (0 when exact)
  isEnd: boolean; adjusted: boolean; warnings: string[];
};
/** stop: the exact stop this step equals; near: the guide stop this step is nearest to. */
export type Swatch = {hex: string; lab: Vec3; lch: Vec3; clipped: boolean; stop: number | null; near: number | null};
export type Result = {
  steps: number; stepsRaised: boolean; stops: Stop[]; swatches: Swatch[]; deltas: number[];
  darkProposed: Endpoint | null; lightProposed: Endpoint | null; path: Vec3[];
  checks: {monotone: boolean; spread: number; even: boolean; spanL: number; spanOk: boolean; clipped: number; hue: HueCheck};
};

export function lowestDarkL(h: number): number {
  for (let L = RULES.darkLRange[0]; L <= RULES.darkLRange[1]; L += 0.5) if (maxChroma(L, h) >= RULES.darkChromaTarget) return L;
  return RULES.darkLRange[1];
}
export function proposeDark(lch: Vec3): Endpoint {
  const L = Math.max(5, Math.min(lowestDarkL(lch[2]), lch[0] - RULES.minGapL));
  return {L, C: Math.min(RULES.darkChromaFactor * lch[1], 0.9 * maxChroma(L, lch[2])), h: lch[2]};
}
export function proposeLight(lch: Vec3): Endpoint {
  const L = Math.min(98, Math.max(RULES.lightTargetL, lch[0] + RULES.minGapL));
  return {L, C: Math.min(lch[1], 0.9 * maxChroma(L, lch[2])), h: lch[2]};
}
/** Keep an end inside the gamut and on its side of the nearest anchor. */
export function constrainEnd(e: Endpoint, side: 'dark' | 'light', anchorL: number): Endpoint {
  const L = side === 'dark' ? Math.min(Math.max(e.L, 2), anchorL - 2) : Math.max(Math.min(e.L, 99), anchorL + 2);
  return {L, C: Math.min(Math.max(e.C, 0), maxChroma(L, e.h)), h: ((e.h % 360) + 360) % 360};
}

type Arc = {pts: Vec3[]; cum: number[]; length: number};
function line(a: Vec3, b: Vec3, n = 240): Arc {
  const pts: Vec3[] = [], cum = [0];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + deltaE2000(pts[i - 1], pts[i]));
  return {pts, cum, length: cum[n]};
}
function at(a: Arc, target: number): Vec3 {
  if (target <= 0) return a.pts[0];
  if (target >= a.length) return a.pts[a.pts.length - 1];
  let lo = 0, hi = a.cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a.cum[m] < target) lo = m; else hi = m; }
  const t = (target - a.cum[lo]) / (a.cum[hi] - a.cum[lo] || 1), p = a.pts[lo], q = a.pts[hi];
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
}

/** Whole numbers of steps per section (each ≥ 1, summing to `intervals`), proportional to the section lengths. Largest remainder. */
export function splitSteps(lengths: number[], intervals: number): number[] {
  const total = lengths.reduce((x, y) => x + y, 0), m = lengths.length;
  const raw = lengths.map(l => (total > 0 ? (l / total) * intervals : intervals / m));
  const k = raw.map(x => Math.max(1, Math.floor(x)));
  let left = intervals - k.reduce((x, y) => x + y, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]).map(p => p[1]);
  for (let j = 0; left > 0; j = (j + 1) % m) { k[order[j]]++; left--; }
  while (left < 0) { const i = k.indexOf(Math.max(...k)); k[i]--; left++; }
  return k;
}
/** Point at arc length `target` along consecutive arcs. */
function atArcs(arcs: Arc[], target: number): Vec3 {
  for (const a of arcs) { if (target <= a.length) return at(a, target); target -= a.length; }
  const last = arcs[arcs.length - 1]; return last.pts[last.pts.length - 1];
}

/** Result of the "hue keeps one direction" check. Indices refer to the list of colors that was checked. */
export type HueCheck =
  | {ok: true; kind: 'grey'}                                   // fewer than two colored steps: a grey ramp, no hue to follow
  | {ok: true; kind: 'ok'; turn: number}                       // total hue turn in degrees (signed)
  | {ok: false; kind: 'turn'; at: number; turn: number}        // the hue changes direction at color `at`
  | {ok: false; kind: 'jump'; from: number; to: number; jump: number}; // hue jumps between two colored neighbours (grey in between)

/**
 * Does the hue move one way, without jumping? Only steps with C* ≥ RULES.hueChroma are read, because a near-grey
 * color has no reliable hue (so a grey ramp passes). Fails on a change of direction (ignoring wobble below
 * RULES.hueWobble) or on a change larger than RULES.hueJump between colored neighbours, which only happens when the
 * path passes the grey axis between two opposite hues. A long sweep in one direction (viridis, 225°) passes.
 */
export function hueCheck(lchs: Vec3[]): HueCheck {
  const idx = lchs.map((c, i) => (c[1] >= RULES.hueChroma ? i : -1)).filter(i => i >= 0);
  if (idx.length < 2) return {ok: true, kind: 'grey'};
  let turn = 0, dir = 0, dirAt = idx[0];
  for (let k = 1; k < idx.length; k++) {
    const a = idx[k - 1], b = idx[k], d = hueDiff(lchs[a][2], lchs[b][2]);
    if (Math.abs(d) > RULES.hueJump) return {ok: false, kind: 'jump', from: a, to: b, jump: Math.abs(d)};
    turn += d;
    if (Math.abs(d) < RULES.hueWobble) continue;
    if (dir !== 0 && Math.sign(d) !== dir) return {ok: false, kind: 'turn', at: dirAt, turn};
    dir = Math.sign(d); dirAt = b;
  }
  return {ok: true, kind: 'ok', turn};
}

export function generate(anchors: Anchor[], s: Settings): Result {
  const items = anchors.map((a, i) => { const lab = hexToLab(a.hex); return {i, a, lab, lch: labToLch(lab)}; }).sort((x, y) => x.lab[0] - y.lab[0]);
  if (!items.length) throw new Error('At least one anchor is needed');
  const darkest = items[0], lightest = items[items.length - 1];
  const darkIsAnchor = items.length > 1 && darkest.lab[0] <= RULES.darkMaxL;
  const lightIsAnchor = items.length > 1 && lightest.lab[0] >= RULES.lightMinL;
  const darkProposed = darkIsAnchor ? null : proposeDark(darkest.lch);
  const lightProposed = lightIsAnchor ? null : proposeLight(lightest.lch);

  const stops: Stop[] = [];
  const mkEnd = (kind: 'dark' | 'light', e: Endpoint, adjusted: boolean): Stop => {
    const lab = lchToLab([e.L, e.C, e.h]);
    return {kind, anchor: null, lab, lch: [e.L, e.C, e.h], hex: labToHex(lab), exact: true, position: 0, nearestDE: 0, isEnd: true, adjusted, warnings: []};
  };
  if (darkProposed) stops.push(mkEnd('dark', constrainEnd(s.dark ?? darkProposed, 'dark', darkest.lab[0]), s.dark != null));
  items.forEach((it, k) => {
    const isEnd = (k === 0 && darkIsAnchor) || (k === items.length - 1 && lightIsAnchor);
    stops.push({kind: 'anchor', anchor: it.i, lab: it.lab, lch: it.lch, hex: it.a.hex.toLowerCase(), exact: isEnd || !!it.a.exact,
      position: 0, nearestDE: 0, isEnd, adjusted: false, warnings: []});
  });
  if (lightProposed) stops.push(mkEnd('light', constrainEnd(s.light ?? lightProposed, 'light', lightest.lab[0]), s.light != null));

  // Warnings: neutral anchors and ties in lightness (hue problems are added after sampling, from hueCheck).
  for (const st of stops) if (st.kind === 'anchor' && st.lch[1] < RULES.neutralChroma) st.warnings.push('neutral: no clear hue');
  for (let i = 1; i < stops.length; i++) if (Math.abs(stops[i].lab[0] - stops[i - 1].lab[0]) < 2) stops[i].warnings.push('almost the same lightness as its neighbour');

  // The path, cut into sections at the exact stops; each section gets a whole number of steps.
  const segs = stops.slice(1).map((st, i) => line(stops[i].lab, st.lab));
  const ex = stops.map((st, i) => (st.exact ? i : -1)).filter(i => i >= 0);
  const n = Math.max(Math.round(s.steps), ex.length, 2);
  const sections = ex.slice(1).map((e, j) => segs.slice(ex[j], e));
  const lengths = sections.map(arcs => arcs.reduce((x, g) => x + g.length, 0));
  const k = splitSteps(lengths, n - 1);

  // Equal ΔE2000 along every section; exact stops kept as they are; samples mapped into the gamut.
  const swatches: Swatch[] = [];
  sections.forEach((arcs, j) => {
    const st = stops[ex[j]]; st.position = swatches.length + 1;
    swatches.push({hex: st.hex, lab: st.lab, lch: st.lch, clipped: false, stop: ex[j], near: null});
    for (let q = 1; q < k[j]; q++) {
      const g = clipToGamut(atArcs(arcs, (lengths[j] * q) / k[j]));
      swatches.push({hex: labToHex(g.lab), lab: g.lab, lch: labToLch(g.lab), clipped: g.clipped, stop: null, near: null});
    }
  });
  const lastStop = stops[ex[ex.length - 1]]; lastStop.position = swatches.length + 1;
  swatches.push({hex: lastStop.hex, lab: lastStop.lab, lch: lastStop.lch, clipped: false, stop: ex[ex.length - 1], near: null});

  // Guides: the nearest step and how far it is.
  stops.forEach((st, i) => {
    if (st.exact) return;
    let best = 0, bd = Infinity;
    swatches.forEach((sw, q) => { if (sw.stop != null) return; const d = deltaE2000(st.lab, sw.lab); if (d < bd) { bd = d; best = q; } });
    if (bd === Infinity) return;
    st.position = best + 1; st.nearestDE = bd;
    if (swatches[best].near == null) swatches[best].near = i;
  });
  const deltas = swatches.slice(1).map((sw, i) => deltaE2000(swatches[i].lab, sw.lab));
  const Ls = swatches.map(sw => sw.lab[0]);
  const hue = hueCheck(swatches.map(sw => sw.lch));
  const stopNear = (i: number, dirn: 1 | -1) => { for (let j = i; j >= 0 && j < swatches.length; j += dirn) { const t = swatches[j].stop ?? swatches[j].near; if (t != null) return t; } return null; };
  const warn = (si: number | null, w: string) => { if (si != null && !stops[si].warnings.includes(w)) stops[si].warnings.push(w); };
  if (hue.kind === 'turn') warn(stopNear(hue.at, -1) ?? stopNear(hue.at, 1), 'the hue turns back here: the ramp bends');
  if (hue.kind === 'jump') {
    const a = stopNear(hue.from, -1), b = stopNear(hue.to, 1);
    if (a != null && b != null) warn(b, `opposite hue to ${stops[a].kind === 'anchor' ? stops[a].hex.toUpperCase() : `the ${stops[a].kind} end`}: the path between them goes through grey`);
  }
  const spread = deltas.length ? Math.max(...deltas) / Math.max(1e-9, Math.min(...deltas)) : 1;
  return {
    steps: n, stepsRaised: n > Math.round(s.steps), stops, swatches, deltas, darkProposed, lightProposed,
    path: segs.flatMap(g => g.pts.filter((_, i) => i % 12 === 0)),
    checks: {monotone: Ls.every((v, i) => i === 0 || v > Ls[i - 1]), spread, even: spread <= RULES.evenSpread,
      spanL: Ls[Ls.length - 1] - Ls[0], spanOk: Ls[Ls.length - 1] - Ls[0] >= RULES.minSpanL, clipped: swatches.filter(x => x.clipped).length, hue},
  };
}

export const DEFAULT_SETTINGS: Settings = {steps: 9, dark: null, light: null};
