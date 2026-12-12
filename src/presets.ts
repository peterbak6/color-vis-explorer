import type {Anchor} from './core/palette.ts';

export type Preset = {id: string; title: string; anchors: Anchor[]; hero: number; source: string; sourceUrl: string};

/** Five dominant colours per species, as published in the fishualize R package. */
export const PRESETS: Preset[] = [
  {
    id: 'salmo-salar', title: 'Atlantic salmon (fishualize)', hero: 0,
    anchors: ['#fb6246', '#e59c1e', '#f5de31', '#ada01f', '#bbc0cd'].map(hex => ({hex})),
    source: 'fishualize · Salmo salar (Schiettekatte, Brandl & Casey)', sourceUrl: 'https://github.com/nschiett/fishualize',
  },
];
