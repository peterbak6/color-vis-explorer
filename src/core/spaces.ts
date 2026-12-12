/** Colour-space explorer: interpolate first → hero → last in six spaces, hero pinned at the same step. */
import {type Vec3, deltaE2000, hexToRgb, hslToRgb, hueDiff, inGamut, labToLch, labToRgb, lchToLab, oklabToRgb, rgbToHex, rgbToHsl, rgbToLab, rgbToOklab} from './color.ts';

export const SPACES = ['RGB', 'HSL', 'CIELAB', 'LCh', 'OKLab', 'OKLCH'] as const;
export type Space = typeof SPACES[number];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const lerpHue = (a: number, b: number, t: number) => (a + hueDiff(a, b) * t + 360) % 360;
const okLch = ([L, a, b]: Vec3): Vec3 => { const h = (Math.atan2(b, a) * 180) / Math.PI; return [L, Math.hypot(a, b), h < 0 ? h + 360 : h]; };
const okLab = ([L, C, h]: Vec3): Vec3 => [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];

/** Interpolate two sRGB colours in a space; returns sRGB (possibly out of gamut). */
export function mix(c1: Vec3, c2: Vec3, t: number, space: Space): Vec3 {
  switch (space) {
    case 'RGB': return lerp3(c1, c2, t);
    case 'HSL': { const a = rgbToHsl(c1), b = rgbToHsl(c2); return hslToRgb([lerpHue(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]); }
    case 'CIELAB': return labToRgb(lerp3(rgbToLab(c1), rgbToLab(c2), t));
    case 'LCh': { const a = labToLch(rgbToLab(c1)), b = labToLch(rgbToLab(c2)); return labToRgb(lchToLab([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerpHue(a[2], b[2], t)])); }
    case 'OKLab': return oklabToRgb(lerp3(rgbToOklab(c1), rgbToOklab(c2), t));
    case 'OKLCH': { const a = okLch(rgbToOklab(c1)), b = okLch(rgbToOklab(c2)); return oklabToRgb(okLab([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerpHue(a[2], b[2], t)])); }
  }
}

export type SpaceRow = {space: Space; strip: string[]; steps: string[]; L: number[]; dE: number[]; spread: number; outOfGamut: number};

const clamp = (c: Vec3): Vec3 => [Math.min(1, Math.max(0, c[0])), Math.min(1, Math.max(0, c[1])), Math.min(1, Math.max(0, c[2]))];

/** first → hero over heroStep−1 intervals, hero → last over the rest; strip = 120 samples for display. */
export function compareSpaces(first: string, hero: string, last: string, n: number, heroStep: number): SpaceRow[] {
  const A = hexToRgb(first), H = hexToRgb(hero), Z = hexToRgb(last);
  const k = heroStep - 1, m = n - 1 - k;
  const sample = (space: Space, u: number) => {  // u in [0, 1] over the whole palette, hero at k/(n-1)
    const uh = k / (n - 1);
    if (u <= uh && k > 0) return mix(A, H, uh ? u / uh : 1, space);
    return m > 0 ? mix(H, Z, (u - uh) / (1 - uh), space) : H;
  };
  return SPACES.map(space => {
    const strip: Vec3[] = Array.from({length: 120}, (_, i) => sample(space, i / 119));
    const st: Vec3[] = Array.from({length: n}, (_, i) => (i < k ? mix(A, H, i / k, space) : i === k ? H : mix(H, Z, (i - k) / m, space)));
    const labs = st.map(c => rgbToLab(clamp(c)));
    const dE = labs.slice(1).map((l, i) => deltaE2000(labs[i], l));
    return {space, strip: strip.map(c => rgbToHex(c)), steps: st.map(c => rgbToHex(c)), L: strip.map(c => rgbToLab(clamp(c))[0]), dE,
      spread: Math.max(...dE) / Math.max(1e-9, Math.min(...dE)), outOfGamut: strip.filter(c => !inGamut(c, 1e-3)).length / strip.length};
  });
}
