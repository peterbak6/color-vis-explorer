import type {Anchor} from './core/palette.ts';

export type Preset = {id: string; title: string; anchors: Anchor[]; source: string; sourceUrl: string};

/**
 * Start palettes, all five colours each, on purpose: students find the ones that break a sequential ramp.
 * Salmon: the dominant colours of Salmo salar as published in the fishualize R package.
 * Harry Potter: a five-colour theme palette from color-hex.com (two near-equal darks, a neutral grey, an off-white).
 * Cursed Child: also from color-hex.com — almost sequential already; pinned it just fails even steps, as guides it passes (nearest steps within ΔE 1.2).
 */
export const PRESETS: Preset[] = [
  {
    id: 'salmo-salar', title: 'fishualize · Atlantic salmon',
    anchors: ['#fb6246', '#e59c1e', '#f5de31', '#ada01f', '#bbc0cd'].map(hex => ({hex})),
    source: 'fishualize · Salmo salar (Schiettekatte, Brandl & Casey)', sourceUrl: 'https://github.com/nschiett/fishualize',
  },
  {
    id: 'harry-potter', title: 'Harry Potter',
    anchors: ['#641e1e', '#c39a1c', '#3d2f22', '#717679', '#efeee9'].map(hex => ({hex})),
    source: 'color-hex.com · Harry Potter color palette', sourceUrl: 'https://www.color-hex.com/color-palette/64222',
  },
  {
    id: 'cursed-child', title: 'Harry Potter and the Cursed Child',
    anchors: ['#f5eca3', '#e5ba40', '#d1a03a', '#c67c29', '#704a1f'].map(hex => ({hex})),
    source: 'color-hex.com · Harry Potter and the Cursed Child', sourceUrl: 'https://www.color-hex.com/',
  },
];
