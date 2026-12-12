/**
 * Image-anchored perceptual sequential palettes (see the course methodology document).
 * Everything here is pure and deterministic: the same anchors and the same choices give the same palette.
 *
 *   anchors → (hero, kept intermediates) → proposed endpoints (gamut rule) → path (two Bezier segments in CIELAB)
 *          → equal-ΔE2000 sampling with the hero pinned → gamut mapping (chroma only) → checks
 */
import {type Vec3, clipToGamut, deltaE2000, hexToLab, hueDiff, labToHex, labToLch, lchToLab, maxChroma} from './color.ts';

export type Anchor = {hex: string; share?: number};
export type AnchorInfo = Anchor & {index: number; lab: Vec3; lch: Vec3; neutral: boolean};
export type Endpoint = {L: number; C: number; h: number};
export type Settings = {
  steps: number;
  enabled: boolean[];          // per anchor
  hero: number;                // anchor index
  dark: Endpoint | null;       // null = use the proposal
  light: Endpoint | null;
  heroStep: number | null;     // null = computed from segment lengths (1-based when fixed)
};

export const RULES = {
  neutralChroma: 10,      // anchors below this C* carry no reliable hue
  darkChromaTarget: 60,   // dark end: lowest L* where the hue can still hold this chroma ...
  darkLRange: [20, 35] as [number, number], // ... clamped to this range
  darkChromaFactor: 0.7,  // dark end chroma relative to the anchor it continues
  lightMinL: 85,          // a lightest anchor at least this light becomes the light end itself
  lightTargetL: 93,       // otherwise a light end is added at this L*
  minGapL: 8,             // endpoints stay at least this far from the hero in L*
  evenSpread: 1.2,        // pass: largest ÷ smallest step
  minSpanL: 50,           // pass: total L* span
};

export function describeAnchors(anchors: Anchor[]): AnchorInfo[] {
  return anchors.map((a, index) => {
    const lab = hexToLab(a.hex), lch = labToLch(lab);
    return {...a, index, lab, lch, neutral: lch[1] < RULES.neutralChroma};
  });
}

/** Proposed hero: largest share × chroma among usable anchors (chroma alone when shares are unknown). */
export function proposeHero(info: AnchorInfo[], enabled: boolean[]): number {
  let best = -1, score = -Infinity;
  for (const a of info) {
    if (!enabled[a.index]) continue;
    const s = (a.share ?? 1) * a.lch[1];
    if (s > score) { score = s; best = a.index; }
  }
  return best < 0 ? 0 : best;
}
export const proposeEnabled = (info: AnchorInfo[]) => info.map(a => !a.neutral);

/** Anchors between the hero and the end of one side, kept only if their hue lies between hero and end, in order. */
function sideAnchors(hero: AnchorInfo, side: AnchorInfo[]): {end: AnchorInfo | null; inner: AnchorInfo[]} {
  if (!side.length) return {end: null, inner: []};
  const end = side[side.length - 1];
  const total = hueDiff(hero.lch[2], end.lch[2]);
  const inner: AnchorInfo[] = [];
  let last = 0;
  for (const a of side.slice(0, -1)) {
    if (Math.abs(total) < 1) break;
    const t = hueDiff(hero.lch[2], a.lch[2]) / total;
    if (t > last && t < 1) { inner.push(a); last = t; }
  }
  return {end, inner};
}

export type Plan = {
  hero: AnchorInfo;
  darkInner: AnchorInfo[]; lightInner: AnchorInfo[];
  darkEnd: Endpoint; lightEnd: Endpoint;
  darkProposed: Endpoint; lightProposed: Endpoint;
  darkFromAnchor: AnchorInfo | null; lightFromAnchor: AnchorInfo | null;
  dropped: AnchorInfo[];
};

export function lowestDarkL(h: number): number {
  for (let L = RULES.darkLRange[0]; L <= RULES.darkLRange[1]; L += 0.5) if (maxChroma(L, h) >= RULES.darkChromaTarget) return L;
  return RULES.darkLRange[1];
}

export function plan(info: AnchorInfo[], s: Settings): Plan {
  const hero = info[s.hero] ?? info[0];
  const usable = info.filter(a => s.enabled[a.index] && a.index !== hero.index);
  const darker = usable.filter(a => a.lch[0] < hero.lch[0]).sort((a, b) => b.lch[0] - a.lch[0]);
  const lighter = usable.filter(a => a.lch[0] >= hero.lch[0]).sort((a, b) => a.lch[0] - b.lch[0]);
  const D = sideAnchors(hero, darker), Lt = sideAnchors(hero, lighter);

  // Light end: the lightest anchor itself if it is light enough, else an added end in its hue.
  let lightProposed: Endpoint, lightFromAnchor: AnchorInfo | null = null, lightInner = Lt.inner;
  if (Lt.end && Lt.end.lch[0] >= RULES.lightMinL) {
    lightProposed = {L: Lt.end.lch[0], C: Lt.end.lch[1], h: Lt.end.lch[2]}; lightFromAnchor = Lt.end;
  } else {
    const base = Lt.end ?? hero, L = Math.max(RULES.lightTargetL, hero.lch[0] + RULES.minGapL);
    lightProposed = {L: Math.min(L, 98), C: Math.min(base.lch[1], 0.9 * maxChroma(Math.min(L, 98), base.lch[2])), h: base.lch[2]};
    if (Lt.end) lightInner = [...Lt.inner, Lt.end];
  }
  // Dark end: the darkest anchor itself if dark enough, else the gamut rule in its hue.
  let darkProposed: Endpoint, darkFromAnchor: AnchorInfo | null = null, darkInner = D.inner;
  if (D.end && D.end.lch[0] <= RULES.darkLRange[1]) {
    darkProposed = {L: D.end.lch[0], C: D.end.lch[1], h: D.end.lch[2]}; darkFromAnchor = D.end;
  } else {
    const base = D.end ?? hero;
    const L = Math.min(lowestDarkL(base.lch[2]), hero.lch[0] - RULES.minGapL);
    darkProposed = {L: Math.max(L, 5), C: Math.min(RULES.darkChromaFactor * base.lch[1], 0.9 * maxChroma(Math.max(L, 5), base.lch[2])), h: base.lch[2]};
    if (D.end) darkInner = [...D.inner, D.end];
  }
  const kept = new Set([hero.index, ...darkInner.map(a => a.index), ...lightInner.map(a => a.index), ...(darkFromAnchor ? [darkFromAnchor.index] : []), ...(lightFromAnchor ? [lightFromAnchor.index] : [])]);
  const dropped = usable.filter(a => !kept.has(a.index));
  return {
    hero, darkInner, lightInner, darkProposed, lightProposed, darkFromAnchor, lightFromAnchor, dropped,
    darkEnd: constrainDark(s.dark ?? darkProposed, hero), lightEnd: constrainLight(s.light ?? lightProposed, hero),
  };
}

/** Keep an endpoint inside the gamut and on the correct side of the hero. */
export function constrainDark(e: Endpoint, hero: AnchorInfo): Endpoint {
  const L = Math.min(Math.max(e.L, 2), hero.lch[0] - 2);
  return {L, C: Math.min(Math.max(e.C, 0), maxChroma(L, e.h)), h: e.h};
}
export function constrainLight(e: Endpoint, hero: AnchorInfo): Endpoint {
  const L = Math.max(Math.min(e.L, 99), hero.lch[0] + 2);
  return {L, C: Math.min(Math.max(e.C, 0), maxChroma(L, e.h)), h: e.h};
}

/** De Casteljau Bezier through control points in CIELAB (two points = straight line). */
export function bezier(points: Vec3[], t: number): Vec3 {
  let p = points.map(q => [...q] as Vec3);
  while (p.length > 1) p = p.slice(1).map((q, i) => [p[i][0] + (q[0] - p[i][0]) * t, p[i][1] + (q[1] - p[i][1]) * t, p[i][2] + (q[2] - p[i][2]) * t] as Vec3);
  return p[0];
}

type Arc = {pts: Vec3[]; cum: number[]; length: number};
function arc(ctrl: Vec3[], n = 600): Arc {
  const pts: Vec3[] = [], cum = [0];
  for (let i = 0; i <= n; i++) pts.push(bezier(ctrl, i / n));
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

export type Swatch = {hex: string; lab: Vec3; lch: Vec3; clipped: boolean; isHero: boolean};
export type Result = {
  plan: Plan; swatches: Swatch[]; steps: number[]; heroStep: number; heroStepAuto: number;
  darkLength: number; lightLength: number;
  checks: {monotone: boolean; spread: number; even: boolean; spanL: number; spanOk: boolean; clipped: number};
  path: Vec3[];   // dense path for plotting
};

export function generate(anchors: Anchor[], s: Settings): Result {
  const info = describeAnchors(anchors);
  const p = plan(info, s);
  const darkCtrl: Vec3[] = [lchToLab([p.darkEnd.L, p.darkEnd.C, p.darkEnd.h]), ...[...p.darkInner].reverse().map(a => a.lab), p.hero.lab];
  const lightCtrl: Vec3[] = [p.hero.lab, ...p.lightInner.map(a => a.lab), lchToLab([p.lightEnd.L, p.lightEnd.C, p.lightEnd.h])];
  const A = arc(darkCtrl), B = arc(lightCtrl);
  const n = Math.max(3, Math.round(s.steps));
  const auto = A.length + B.length > 0 ? Math.round(((n - 1) * A.length) / (A.length + B.length)) : 0;
  const k = s.heroStep != null ? Math.min(n - 1, Math.max(0, s.heroStep - 1)) : auto;
  const labs: Vec3[] = [];
  for (let j = 0; j < k; j++) labs.push(at(A, (A.length * j) / k));
  labs.push(p.hero.lab);
  const m = n - 1 - k;
  for (let j = 1; j <= m; j++) labs.push(at(B, (B.length * j) / m));
  const swatches: Swatch[] = labs.map((lab, i) => {
    const g = i === k ? {lab: p.hero.lab, clipped: false} : clipToGamut(lab);
    return {hex: i === k ? p.hero.hex.toLowerCase() : labToHex(g.lab), lab: g.lab, lch: labToLch(g.lab), clipped: g.clipped, isHero: i === k};
  });
  const steps = swatches.slice(1).map((sw, i) => deltaE2000(swatches[i].lab, sw.lab));
  const Ls = swatches.map(sw => sw.lab[0]);
  const spread = Math.max(...steps) / Math.max(1e-9, Math.min(...steps));
  return {
    plan: p, swatches, steps, heroStep: k + 1, heroStepAuto: auto + 1, darkLength: A.length, lightLength: B.length,
    checks: {monotone: Ls.every((v, i) => i === 0 || v > Ls[i - 1]), spread, even: spread <= RULES.evenSpread, spanL: Ls[Ls.length - 1] - Ls[0], spanOk: Ls[Ls.length - 1] - Ls[0] >= RULES.minSpanL, clipped: swatches.filter(x => x.clipped).length},
    path: [...A.pts.filter((_, i) => i % 6 === 0), ...B.pts.filter((_, i) => i % 6 === 0)],
  };
}

export function defaultSettings(anchors: Anchor[], steps = 9): Settings {
  const info = describeAnchors(anchors);
  const enabled = proposeEnabled(info);
  return {steps, enabled, hero: proposeHero(info, enabled), dark: null, light: null, heroStep: null};
}

/** The source as given: anchors in their listed order, interpolated piecewise in CIELAB to n steps. */
export function asGiven(anchors: Anchor[], n: number): Swatch[] {
  const labs = anchors.map(a => hexToLab(a.hex));
  const out: Swatch[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (labs.length - 1), j = Math.min(labs.length - 2, Math.floor(t)), u = t - j;
    const lab: Vec3 = labs.length === 1 ? labs[0] : [labs[j][0] + (labs[j + 1][0] - labs[j][0]) * u, labs[j][1] + (labs[j + 1][1] - labs[j][1]) * u, labs[j][2] + (labs[j + 1][2] - labs[j][2]) * u];
    out.push({hex: labToHex(lab), lab, lch: labToLch(lab), clipped: false, isHero: false});
  }
  return out;
}

export const stepsOf = (sw: {lab: Vec3}[]) => sw.slice(1).map((s, i) => deltaE2000(sw[i].lab, s.lab));
