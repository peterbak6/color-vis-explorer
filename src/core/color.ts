/**
 * Colour maths, dependency-free. sRGB (D65), CIE XYZ, CIELAB / LCh(ab), OKLab / OKLCH, HSL, CIEDE2000.
 * Conventions: rgb = gamma-encoded sRGB in [0, 1] (may fall outside when out of gamut); Lab L in [0, 100]; hue in degrees.
 */
export type Vec3 = [number, number, number];

const D65: Vec3 = [0.95047, 1, 1.08883];
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.sign(c) * Math.abs(c) ** (1 / 2.4) - 0.055);

export function hexToRgb(hex: string): Vec3 {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) throw new Error(`Not a hex colour: ${hex}`);
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3;
}
export function rgbToHex(rgb: Vec3): string {
  return '#' + rgb.map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('');
}
export const isHex = (s: string) => /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(s.trim());

export function rgbToXyz([r, g, b]: Vec3): Vec3 {
  const R = toLin(r), G = toLin(g), B = toLin(b);
  return [0.4124564 * R + 0.3575761 * G + 0.1804375 * B, 0.2126729 * R + 0.7151522 * G + 0.072175 * B, 0.0193339 * R + 0.119192 * G + 0.9503041 * B];
}
export function xyzToRgb([x, y, z]: Vec3): Vec3 {
  const R = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const G = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const B = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  return [toGam(R), toGam(G), toGam(B)];
}
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const fi = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
export function xyzToLab([x, y, z]: Vec3): Vec3 {
  const fx = f(x / D65[0]), fy = f(y / D65[1]), fz = f(z / D65[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export function labToXyz([L, a, b]: Vec3): Vec3 {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  return [fi(fx) * D65[0], fi(fy) * D65[1], fi(fz) * D65[2]];
}
export const rgbToLab = (rgb: Vec3) => xyzToLab(rgbToXyz(rgb));
export const labToRgb = (lab: Vec3) => xyzToRgb(labToXyz(lab));
export const hexToLab = (hex: string) => rgbToLab(hexToRgb(hex));
export const labToHex = (lab: Vec3) => rgbToHex(labToRgb(lab));

export function labToLch([L, a, b]: Vec3): Vec3 {
  const h = (Math.atan2(b, a) * 180) / Math.PI;
  return [L, Math.hypot(a, b), h < 0 ? h + 360 : h];
}
export function lchToLab([L, C, h]: Vec3): Vec3 {
  const r = (h * Math.PI) / 180;
  return [L, C * Math.cos(r), C * Math.sin(r)];
}

// OKLab (Björn Ottosson, 2020), from linear sRGB.
export function rgbToOklab([r, g, b]: Vec3): Vec3 {
  const R = toLin(r), G = toLin(g), B = toLin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function oklabToRgb([L, a, b]: Vec3): Vec3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [toGam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), toGam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), toGam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}

export function rgbToHsl([r, g, b]: Vec3): Vec3 {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return [h, s, l];
}
export function hslToRgb([h, s, l]: Vec3): Vec3 {
  const c = (1 - Math.abs(2 * l - 1)) * s, hp = ((h % 360) + 360) % 360 / 60, x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return [r + m, g + m, b + m];
}

/** CIEDE2000 colour difference between two CIELAB colours (kL = kC = kH = 1). */
export function deltaE2000(l1: Vec3, l2: Vec3): number {
  const [L1, a1, b1] = l1, [L2, a2, b2] = l2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const ap1 = (1 + G) * a1, ap2 = (1 + G) * a2;
  const Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hue = (b: number, a: number) => { if (a === 0 && b === 0) return 0; const h = (Math.atan2(b, a) * 180) / Math.PI; return h < 0 ? h + 360 : h; };
  const hp1 = hue(b1, ap1), hp2 = hue(b2, ap2);
  const dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = 0;
  if (Cp1 * Cp2 !== 0) { dh = hp2 - hp1; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh * Math.PI) / 360);
  const Lm = (L1 + L2) / 2, Cpm = (Cp1 + Cp2) / 2;
  let hm = hp1 + hp2;
  if (Cp1 * Cp2 !== 0) { if (Math.abs(hp1 - hp2) > 180) hm += hp1 + hp2 < 360 ? 360 : -360; hm /= 2; }
  const rad = (d: number) => (d * Math.PI) / 180;
  const T = 1 - 0.17 * Math.cos(rad(hm - 30)) + 0.24 * Math.cos(rad(2 * hm)) + 0.32 * Math.cos(rad(3 * hm + 6)) - 0.2 * Math.cos(rad(4 * hm - 63));
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), Sc = 1 + 0.045 * Cpm, Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

export const inGamut = (rgb: Vec3, eps = 1e-4) => rgb.every(c => c >= -eps && c <= 1 + eps);
export const labInGamut = (lab: Vec3) => inGamut(labToRgb(lab));

/** Largest CIELAB chroma at (L, h) that still fits in sRGB. */
export function maxChroma(L: number, h: number): number {
  if (L <= 0 || L >= 100) return 0;
  let lo = 0, hi = 200;
  for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (labInGamut(lchToLab([L, m, h]))) lo = m; else hi = m; }
  return lo;
}
/** Gamut mapping that keeps lightness and hue: reduce chroma until the colour fits. */
export function clipToGamut(lab: Vec3): {lab: Vec3; clipped: boolean} {
  if (labInGamut(lab)) return {lab, clipped: false};
  const [L, C, h] = labToLch(lab);
  const Lc = Math.min(99.99, Math.max(0.01, L));
  return {lab: lchToLab([Lc, Math.min(C, maxChroma(Lc, h)), h]), clipped: true};
}

/** Signed shortest hue difference b − a in degrees, in (−180, 180]. */
export const hueDiff = (a: number, b: number) => { let d = (b - a) % 360; if (d > 180) d -= 360; if (d <= -180) d += 360; return d; };
