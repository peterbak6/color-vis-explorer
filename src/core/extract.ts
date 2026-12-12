/**
 * Dominant colours from pixels: k-means in OKLab with k-means++ seeding and a fixed-seed RNG,
 * so the same image always gives the same colours.
 */
import {type Vec3, oklabToRgb, rgbToHex, rgbToOklab} from './color.ts';

export type Dominant = {hex: string; share: number};

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const d2 = (a: Vec3, b: Vec3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

export function kmeans(points: Vec3[], k: number, seed = 7, iters = 30): {centers: Vec3[]; counts: number[]} {
  if (points.length === 0) return {centers: [], counts: []};
  k = Math.min(k, points.length);
  const rand = rng(seed);
  const centers: Vec3[] = [points[Math.floor(rand() * points.length)]];
  const dist = points.map(p => d2(p, centers[0]));
  while (centers.length < k) {
    const total = dist.reduce((s, v) => s + v, 0);
    let r = rand() * total, i = 0;
    while (i < points.length - 1 && r > dist[i]) { r -= dist[i]; i++; }
    centers.push(points[i]);
    for (let j = 0; j < points.length; j++) dist[j] = Math.min(dist[j], d2(points[j], points[i]));
  }
  const label = new Int32Array(points.length);
  let counts = new Array(k).fill(0);
  for (let it = 0; it < iters; it++) {
    let moved = false;
    for (let j = 0; j < points.length; j++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) { const d = d2(points[j], centers[c]); if (d < bd) { bd = d; best = c; } }
      if (label[j] !== best) { label[j] = best; moved = true; }
    }
    const sum = centers.map(() => [0, 0, 0] as Vec3); counts = new Array(k).fill(0);
    for (let j = 0; j < points.length; j++) { const c = label[j]; counts[c]++; sum[c][0] += points[j][0]; sum[c][1] += points[j][1]; sum[c][2] += points[j][2]; }
    for (let c = 0; c < k; c++) if (counts[c]) centers[c] = [sum[c][0] / counts[c], sum[c][1] / counts[c], sum[c][2] / counts[c]];
    if (!moved && it > 0) break;
  }
  return {centers, counts};
}

/** RGBA bytes (as from a canvas) → up to k dominant colours, largest share first. Transparent pixels and clusters below minShare (edge pixels) are ignored. */
export function dominantColors(rgba: Uint8ClampedArray | number[], k = 6, seed = 7, minShare = 0.01): Dominant[] {
  const pts: Vec3[] = [];
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 200) continue;
    pts.push(rgbToOklab([rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255]));
  }
  const {centers, counts} = kmeans(pts, k, seed);
  const n = counts.reduce((s, v) => s + v, 0) || 1;
  return centers.map((c, i) => ({hex: rgbToHex(oklabToRgb(c)), share: counts[i] / n}))
    .filter(d => d.share >= minShare).sort((a, b) => b.share - a.share);
}
