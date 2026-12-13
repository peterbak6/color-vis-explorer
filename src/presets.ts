import type {Anchor} from './core/palette.ts';

export type Preset = {id: string; title: string; anchors: Anchor[]; source: string; sourceUrl: string};

/** Five dominant colours per species, as published in the fishualize R package (all five on purpose: students find the two that break the ramp). */
export const PRESETS: Preset[] = [
  {
    id: 'salmo-salar', title: 'Atlantic salmon (fishualize)',
    anchors: ['#fb6246', '#e59c1e', '#f5de31', '#ada01f', '#bbc0cd'].map(hex => ({hex})),
    source: 'fishualize · Salmo salar (Schiettekatte, Brandl & Casey)', sourceUrl: 'https://github.com/nschiett/fishualize',
  },
];
