import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deltaE2000, hexToLab, labToHex, labToLch, maxChroma, rgbToHsl, hexToRgb, rgbToOklab, clipToGamut, labInGamut} from './color.ts';
import {dominantColors, kmeans} from './extract.ts';
import {asGiven, defaultSettings, describeAnchors, generate, plan, stepsOf, type Settings} from './palette.ts';
import {compareSpaces} from './spaces.ts';

const close = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ± ${tol}, got ${a}`);
const SALMON = ['#fb6246', '#e59c1e', '#f5de31', '#ada01f', '#bbc0cd'].map(hex => ({hex}));

test('CIELAB and LCh of reference colours (values from colour-science)', () => {
  const lab = hexToLab('#FB6246'); close(lab[0], 61.4, 0.15); close(lab[1], 56.9, 0.3); close(lab[2], 45.9, 0.3);
  close(labToLch(lab)[2], 38.9, 0.3);
  close(hexToLab('#FFFF00')[0], 97.1, 0.15); close(hexToLab('#0000FF')[0], 32.3, 0.15);
});
test('round trip hex → Lab → hex', () => {
  for (const h of ['#fb6246', '#0b7a75', '#08306b', '#f7fbff', '#000000', '#ffffff']) assert.equal(labToHex(hexToLab(h)), h);
});
test('CIEDE2000 matches published test pairs (Sharma et al. 2005)', () => {
  close(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]), 2.0425, 1e-3);
  close(deltaE2000([50, -1, 2], [50, 0, 0]), 2.3669, 1e-3);
  close(deltaE2000([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387]), 1.2644, 1e-3);
  close(deltaE2000([22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619]), 2.0373, 1e-3);
});
test('HSL and OKLab sanity', () => {
  const hsl = rgbToHsl(hexToRgb('#ffff00')); close(hsl[0], 60, 1e-6); close(hsl[2], 0.5, 1e-6);
  close(rgbToOklab(hexToRgb('#ffffff'))[0], 1, 1e-4);
});
test('gamut: max chroma at the salmon hue and clipping keeps L and h', () => {
  close(maxChroma(30, 39), 68, 1.5); close(maxChroma(20, 39), 48, 1.5);
  const g = clipToGamut([30, 70 * Math.cos(39.5 * Math.PI / 180), 70 * Math.sin(39.5 * Math.PI / 180)]);
  assert.ok(g.clipped && labInGamut(g.lab)); close(g.lab[0], 30, 1e-6); close(labToLch(g.lab)[2], 39.5, 1e-6);
});
test('k-means is deterministic and finds two clear clusters', () => {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < 50; i++) { pts.push([0.2 + i * 1e-4, 0, 0]); pts.push([0.9 - i * 1e-4, 0.1, 0]); }
  const a = kmeans(pts, 2, 7), b = kmeans(pts, 2, 7);
  assert.deepEqual(a.centers, b.centers); assert.deepEqual([...a.counts].sort(), [50, 50]);
  const px: number[] = []; for (let i = 0; i < 30; i++) px.push(255, 0, 0, 255); for (let i = 0; i < 10; i++) px.push(0, 0, 255, 255); px.push(0, 255, 0, 0);
  const d = dominantColors(px, 2); assert.equal(d[0].hex, '#ff0000'); close(d[0].share, 0.75, 1e-9);
});
test('salmon: anchor rules drop the neutral and the olive, keep the orange', () => {
  const info = describeAnchors(SALMON);
  const s = defaultSettings(SALMON);
  assert.deepEqual(s.enabled, [true, true, true, true, false]);       // gray-blue is neutral
  const p = plan(info, {...s, hero: 0});
  assert.deepEqual(p.lightInner.map(a => a.hex), ['#e59c1e']);
  assert.deepEqual(p.dropped.map(a => a.hex), ['#ada01f']);
  assert.equal(p.lightFromAnchor?.hex, '#f5de31');                     // yellow (L* 88 ≥ 85) is the light end
});
test('salmon with the prototype dark end reproduces version 4 (hero at step 4, even steps)', () => {
  const s: Settings = {...defaultSettings(SALMON), hero: 0, dark: {L: 30, C: 50, h: 35}};
  const r = generate(SALMON, s);
  assert.equal(r.heroStep, 4);
  assert.equal(r.swatches[3].hex, '#fb6246');
  assert.equal(r.swatches[8].hex, '#f5de31');
  const v4 = ['#85231c', '#ae392a', '#d34d38', '#fb6246', '#f57a3d', '#f29035', '#f0a72f', '#f1c02c', '#f5de31'];
  r.swatches.forEach((sw, i) => assert.ok(deltaE2000(sw.lab, hexToLab(v4[i])) < 1.2, `step ${i + 1}: ${sw.hex} vs ${v4[i]}`));
  assert.ok(r.checks.monotone); assert.ok(r.checks.spread < 1.1, `spread ${r.checks.spread}`);
});
test('fixed hero step and endpoint constraints', () => {
  const s: Settings = {...defaultSettings(SALMON), hero: 0, heroStep: 6, dark: {L: 90, C: 200, h: 39}};
  const r = generate(SALMON, s);
  assert.equal(r.heroStep, 6); assert.equal(r.swatches[5].hex, '#fb6246');
  assert.ok(r.plan.darkEnd.L < r.plan.hero.lch[0]);                    // dark end stays darker than the hero
  assert.ok(r.plan.darkEnd.C <= maxChroma(r.plan.darkEnd.L, 39) + 1e-6); // and inside the gamut
});
test('as-given interpolation of the salmon goes up and down in L*', () => {
  const g = asGiven(SALMON, 9), L = g.map(x => x.lab[0]);
  assert.ok(!L.every((v, i) => i === 0 || v > L[i - 1]));
  assert.equal(stepsOf(g).length, 8);
});
test('space explorer pins the hero in every space', () => {
  const rows = compareSpaces('#2050c0', '#80a040', '#f0d020', 9, 5);
  assert.equal(rows.length, 6);
  for (const r of rows) { assert.equal(r.steps.length, 9); assert.equal(r.steps[4], '#80a040'); }
});
