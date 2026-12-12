import {useMemo} from 'react';
import {compareSpaces} from '../core/spaces.ts';
import {MiniStrip, Sparkline} from './Charts.tsx';

/** Opt-in panel: the generated palette's first colour, hero and last colour, interpolated in six spaces. */
export function SpaceExplorer({first, hero, last, n, heroStep, palette, spread}: {first: string; hero: string; last: string; n: number; heroStep: number; palette: string[]; spread: number}) {
  const rows = useMemo(() => compareSpaces(first, hero, last, n, heroStep), [first, hero, last, n, heroStep]);
  return (
    <details className="explorer">
      <summary>Color-space explorer <span>interpolate first → hero → last in six color spaces</span></summary>
      <p className="explorer-note">Same three colors, straight-line interpolation in each space; the hero stays at step {heroStep}. Compare the lightness curve and the step evenness (largest ÷ smallest ΔE2000; 1.00 is perfectly even) with the generated palette.</p>
      <table>
        <thead><tr><th>Space</th><th>Continuous</th><th>{n} steps</th><th>L* along the path</th><th>Spread</th></tr></thead>
        <tbody>
          <tr className="ours"><td>Generated</td><td><MiniStrip hexes={palette} /></td><td><MiniStrip hexes={palette} outline={heroStep - 1} /></td><td /><td><b>{spread.toFixed(2)}</b></td></tr>
          {rows.map(r => (
            <tr key={r.space}>
              <td>{r.space}{r.outOfGamut > 0.02 && <small>{Math.round(r.outOfGamut * 100)}% outside sRGB, clipped</small>}</td>
              <td><div className="gradient" style={{background: `linear-gradient(90deg, ${r.strip.join(',')})`}} /></td>
              <td><MiniStrip hexes={r.steps} outline={heroStep - 1} /></td>
              <td><Sparkline L={r.L} /></td>
              <td><b className={r.spread <= 1.2 ? 'ok' : ''}>{r.spread.toFixed(2)}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
