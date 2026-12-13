import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deltaE2000, hexToLab, labToHex, labToLch, maxChroma, rgbToHsl, hexToRgb, rgbToOklab, clipToGamut, labInGamut} from './color.ts';
import {dominantColors, kmeans} from './extract.ts';
import {DEFAULT_SETTINGS, generate, hueCheck, splitSteps} from './palette.ts';

const close = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ± ${tol}, got ${a}`);
const A = (...hex: string[]) => hex.map(h => ({hex: h}));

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
test('splitSteps: whole steps in proportion, at least one per section, summing up', () => {
  assert.deepEqual(splitSteps([1, 1], 8), [4, 4]);
  assert.deepEqual(splitSteps([40.9, 42.0], 9), [4, 5]);
  assert.deepEqual(splitSteps([100, 1, 1], 5), [3, 1, 1]);
});
const E = (...hs: string[]) => hs.map(hex => ({hex, exact: true}));
test('one color → proposed dark and light ends in its hue, even steps; pinned it appears exactly', () => {
  const r = generate(A('#fb6246'), DEFAULT_SETTINGS);
  assert.equal(r.stops.length, 3); assert.equal(r.stops[1].exact, false); assert.ok(r.stops[1].nearestDE < 3);
  assert.ok(r.checks.monotone); assert.ok(r.checks.even, `spread ${r.checks.spread}`);
  close(r.stops[0].lch[2], 38.9, 0.6); close(r.stops[2].lch[2], 38.9, 0.6);
  const p = generate(E('#fb6246'), DEFAULT_SETTINGS);
  assert.equal(p.swatches[p.stops[1].position - 1].hex, '#fb6246'); assert.equal(p.stops[1].nearestDE, 0);
});
test('salmon red + orange + yellow as guides: yellow is the light end and exact, checks pass', () => {
  const r = generate(A('#fb6246', '#e59c1e', '#f5de31'), DEFAULT_SETTINGS);
  assert.deepEqual(r.stops.map(s => s.kind), ['dark', 'anchor', 'anchor', 'anchor']);
  assert.deepEqual(r.stops.map(s => s.exact), [true, false, false, true]);
  assert.equal(r.swatches[r.swatches.length - 1].hex, '#f5de31');
  assert.ok(r.checks.monotone && r.checks.even && r.checks.spanOk && r.checks.hue.ok, JSON.stringify(r.checks));
});
test('guide vs pinned with an even number of steps (purple, 10 steps)', () => {
  const g = generate(A('#1915C5', '#BB9CEC', '#F6FFEA'), {steps: 10, dark: null, light: null});
  const p = generate([{hex: '#1915C5'}, {hex: '#BB9CEC', exact: true}, {hex: '#F6FFEA'}], {steps: 10, dark: null, light: null});
  assert.ok(g.checks.even, `guide spread ${g.checks.spread}`); assert.ok(g.stops[1].nearestDE > 0);
  assert.ok(!p.checks.even, `pinned spread ${p.checks.spread}`); assert.ok(p.swatches.some(s => s.hex === '#bb9cec'));
});
test('the full fishualize salmon set warns about the olive and the gray-blue', () => {
  const r = generate(A('#fb6246', '#e59c1e', '#f5de31', '#ada01f', '#bbc0cd'), DEFAULT_SETTINGS);
  const w = Object.fromEntries(r.stops.filter(s => s.kind === 'anchor').map(s => [s.hex, s.warnings.join('; ')]));
  assert.match(w['#bbc0cd'], /neutral/); assert.match(w['#ada01f'] + w['#e59c1e'] + w['#fb6246'], /turns back/);
  assert.equal(r.checks.hue.kind, 'turn');
  assert.ok(!r.checks.even || !r.checks.monotone);
});
test('a pasted palette, all pinned, is measured as it is (YlOrRd)', () => {
  const hs = ['#ffffcc', '#ffeda0', '#fed976', '#feb24c', '#fd8d3c', '#fc4e2a', '#e31a1c', '#bd0026', '#800026'];
  const r = generate(E(...hs), DEFAULT_SETTINGS);
  assert.deepEqual(r.swatches.map(s => s.hex), [...hs].reverse());
  close(r.checks.spread, 2.32, 0.02);
});
test('user ends stay in gamut and on their side; steps raised for many pinned colors', () => {
  const r = generate(A('#fb6246'), {steps: 9, dark: {L: 90, C: 200, h: 39}, light: null});
  assert.ok(r.stops[0].lab[0] < 61.4); assert.ok(r.stops[0].lch[1] <= maxChroma(r.stops[0].lab[0], 39) + 1e-6);
  const many = generate(E('#330000', '#aa2200', '#ee6633', '#ffaa88', '#ffeedd'), {steps: 3, dark: null, light: null});
  assert.equal(many.steps, 5); assert.ok(many.stepsRaised);
  assert.equal(generate(A('#330000', '#aa2200', '#ee6633', '#ffaa88', '#ffeedd'), {steps: 3, dark: null, light: null}).steps, 3);
});

// Hue check on known palettes, dark → light. ColorBrewer and matplotlib values as published.
const KNOWN: Record<string, [string[], 'grey' | 'ok' | 'turn' | 'jump']> = {
  Greys: [['#000000', '#252525', '#525252', '#737373', '#969696', '#bdbdbd', '#d9d9d9', '#f0f0f0', '#ffffff'], 'grey'],
  Blues: [['#08306b', '#08519c', '#2171b5', '#4292c6', '#6baed6', '#9ecae1', '#c6dbef', '#deebf7', '#f7fbff'], 'ok'],
  YlOrRd: [['#800026', '#bd0026', '#e31a1c', '#fc4e2a', '#fd8d3c', '#feb24c', '#fed976', '#ffeda0', '#ffffcc'], 'ok'],
  viridis: [['#440154', '#472d7b', '#3b528b', '#2c728e', '#21918c', '#28ae80', '#5ec962', '#addc30', '#fde725'], 'ok'],
  magma: [['#000004', '#1c1044', '#4f127b', '#812581', '#b5367a', '#e55964', '#fb8761', '#fec287', '#fcfdbf'], 'ok'],
  'Lego (blue end, orange, sky blue)': [['#2C45BE', '#7C5499', '#9E6279', '#B3705D', '#CA8234', '#B29D85', '#9DAAAA', '#61BDE2', '#D4EFFD'], 'jump'],
};
for (const [name, [hexes, kind]] of Object.entries(KNOWN)) {
  test(`hue check: ${name} → ${kind}`, () => assert.equal(hueCheck(hexes.map(h => labToLch(hexToLab(h)))).kind, kind));
}
test('hue check inside generate: salmon 3 colors pass, the Lego pair warns about grey', () => {
  assert.ok(generate(A('#fb6246', '#e59c1e', '#f5de31'), DEFAULT_SETTINGS).checks.hue.ok);
  const r = generate(A('#CA8234', '#61BDE2'), {steps: 9, dark: {L: 35, C: 75, h: 297}, light: null});
  assert.equal(r.checks.hue.kind, 'jump');
  assert.match(r.stops.map(s => s.warnings.join()).join(), /opposite hue to #CA8234: the path between them goes through grey/);
});

test('Cursed Child: pinned it just fails even steps; as guides all checks pass and every color stays within ΔE 1.5', () => {
  const hs = ['#f5eca3', '#e5ba40', '#d1a03a', '#c67c29', '#704a1f'];
  const pinned = generate(hs.map(hex => ({hex, exact: true})), DEFAULT_SETTINGS);
  assert.ok(!pinned.checks.even && pinned.checks.monotone && pinned.checks.hue.ok && pinned.checks.spanOk);
  const g = generate(hs.map(hex => ({hex})), DEFAULT_SETTINGS);
  assert.ok(g.checks.even && g.checks.monotone && g.checks.hue.ok && g.checks.spanOk && g.checks.clipped === 0, JSON.stringify(g.checks));
  assert.ok(g.stops.every(s => s.nearestDE < 1.5));
});
