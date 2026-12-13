import {useMemo, useRef} from 'react';
import {type Vec3, labToHex, lchToLab, maxChroma} from '../core/color.ts';
import type {Result, Stop} from '../core/palette.ts';
import {rng} from '../core/extract.ts';

const f1 = (v: number) => v.toFixed(1);
export type Key = string;  // 'dark' | 'light' | `a${anchorIndex}`
export const keyOf = (s: Stop): Key => (s.kind === 'anchor' ? `a${s.anchor}` : s.kind);
/** gesture: one undo step per gesture (a drag, a run of key presses, a color-picker session). */
export type Edit = (stop: Stop, lch: Vec3, gesture: string) => void;
type HoverProps = {hover: Key | null; onHover: (k: Key | null) => void};

/** Compact palette: swatch, hex and L* per step; ΔE in the gaps. Your exact colors and each guide's nearest step react to hover. */
export function PaletteStrip({r, hover, onHover}: {r: Result} & HoverProps) {
  return (
    <div className="strip" role="list" aria-label="Generated palette">
      {r.swatches.map((s, i) => {
        const si = s.stop ?? s.near, st = si != null ? r.stops[si] : null, on = st != null && keyOf(st) === hover;
        return (
          <div key={i} className="cell-wrap">
            <div role="listitem" className={`sw${s.stop != null ? ' stop' : s.near != null ? ' near' : ''}${on ? ' on' : ''}`}
              onMouseEnter={() => st && onHover(keyOf(st))} onMouseLeave={() => onHover(null)}
              title={`${s.hex.toUpperCase()} · L* ${f1(s.lab[0])} · C* ${f1(s.lch[1])} · h ${Math.round(s.lch[2])}°${st ? (st.kind !== 'anchor' ? ` · ${st.kind} end` : s.stop != null ? ' · your color, exact' : ` · nearest to your ${st.hex.toUpperCase()} (ΔE ${f1(st.nearestDE)})`) : ''}${s.clipped ? ' · chroma reduced to fit sRGB' : ''}`}>
              <i style={{background: s.hex}} />
              <b>{s.hex.toUpperCase()}</b>
              <small>L* {Math.round(s.lab[0])}</small>
            </div>
            {i < r.deltas.length && <em className="gap" aria-label={`ΔE ${f1(r.deltas[i])}`}>{f1(r.deltas[i])}</em>}
          </div>
        );
      })}
    </div>
  );
}

let gestureId = 0;
function makeDrag(svgRef: React.RefObject<SVGSVGElement | null>, w: number, h: number, onMove: (x: number, y: number, gesture: string) => void) {
  return (ev: React.PointerEvent) => {
    ev.preventDefault();
    const svg = svgRef.current!, g = `drag${++gestureId}`;
    const move = (e: PointerEvent) => { const b = svg.getBoundingClientRect(); onMove(((e.clientX - b.left) * w) / b.width, ((e.clientY - b.top) * h) / b.height, g); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
}

const R_POINT = 6, R_HOVER = 9;
/** Stroke for a light color's outline, so a pale slice still shows on white. */
const ink = (lch: Vec3) => (lch[0] > 78 ? labToHex(lchToLab([lch[0] - 30, lch[1], lch[2]])) : labToHex(lchToLab(lch)));

/** Points: one size. White stroke = steps the tool computed; black stroke = your colors and the ends (draggable). Hover enlarges. */
function Points({r, hover, onHover, pos, dragFor, keyStep}: HoverProps & {
  r: Result; pos: (lab: Vec3, lch: Vec3) => [number, number];
  dragFor: (s: Stop) => (ev: React.PointerEvent) => void; keyStep: (s: Stop, dx: number, dy: number) => void;
}) {
  const ordered = [...r.stops].sort((a, b) => Number(keyOf(a) === hover) - Number(keyOf(b) === hover));
  return <>
    {r.swatches.filter(s => s.stop == null).map((s, i) => { const [x, y] = pos(s.lab, s.lch); return <circle key={`s${i}`} cx={x} cy={y} r={R_POINT} fill={s.hex} stroke="#fff" strokeWidth={1.5} />; })}
    {ordered.map(st => {
      const [x, y] = pos(st.lab, st.lch), k = keyOf(st), on = k === hover;
      const label = st.kind === 'anchor' ? st.hex.toUpperCase() : `${st.kind} end`;
      return (
        <g key={k} className="handle" tabIndex={0} role="slider" aria-valuenow={Math.round(st.lch[0])}
          aria-label={`${label}: L* ${f1(st.lch[0])}, C* ${f1(st.lch[1])}, hue ${Math.round(st.lch[2])}°. Drag, or use the arrow keys.`}
          onPointerDown={dragFor(st)} onMouseEnter={() => onHover(k)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(k)} onBlur={() => onHover(null)}
          onKeyDown={e => { const d = e.shiftKey ? 5 : 1; const m = ({ArrowUp: [0, d], ArrowDown: [0, -d], ArrowRight: [d, 0], ArrowLeft: [-d, 0]} as Record<string, number[]>)[e.key]; if (m) { e.preventDefault(); keyStep(st, m[0], m[1]); } }}>
          <circle cx={x} cy={y} r={on ? R_HOVER : R_POINT} fill={st.hex} stroke="#222" strokeWidth={1.5} />
          {on && <text x={x + 13} y={y + 4} className="handle-label">{label}</text>}
        </g>
      );
    })}
  </>;
}

/** One gamut slice per color you control: filled with the color, outlined with one dotted line; the hovered one stands out. */
function Slices({r, hover, poly}: {r: Result; hover: Key | null; poly: (st: Stop) => string}) {
  return <>{r.stops.map(st => { const on = keyOf(st) === hover;
    return <polygon key={keyOf(st)} points={poly(st)} fill={st.hex} fillOpacity={on ? 0.32 : 0.13} stroke={ink(st.lch)} strokeWidth={on ? 1.6 : 1.1} strokeDasharray="2 3" />; })}</>;
}

/** Side view: lightness × chroma; each color's gamut slice at its own hue. Drag: up/down = lightness, sideways = chroma. */
export function SideView({r, hover, onHover, onEdit}: {r: Result; onEdit: Edit} & HoverProps) {
  const W = 380, H = 300, m = {l: 34, r: 12, t: 12, b: 30}, w = W - m.l - m.r, h = H - m.t - m.b, Cmax = 120;
  const X = (c: number) => m.l + (Math.min(c, Cmax) / Cmax) * w, Y = (L: number) => m.t + h - (L / 100) * h;
  const ref = useRef<SVGSVGElement>(null);
  const poly = (st: Stop) => { const p = [`${X(0)},${Y(0)}`]; for (let L = 1; L <= 99; L += 2) p.push(`${X(maxChroma(L, st.lch[2]))},${Y(L)}`); p.push(`${X(0)},${Y(100)}`); return p.join(' '); };
  const set = (st: Stop, L: number, C: number, g: string) => { L = Math.min(99, Math.max(1, L)); onEdit(st, [L, Math.min(Math.max(0, C), maxChroma(L, st.lch[2])), st.lch[2]], g); };
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="view" role="group" aria-label="Side view: lightness versus chroma">
      {[0, 25, 50, 75, 100].map(v => <g key={v}><line x1={m.l} x2={m.l + w} y1={Y(v)} y2={Y(v)} stroke="#eeebe7" /><text x={m.l - 6} y={Y(v) + 4} textAnchor="end">{v}</text></g>)}
      {[0, 50, 100].map(c => <text key={c} x={X(c)} y={H - 10} textAnchor="middle">{c}</text>)}
      <Slices r={r} hover={hover} poly={poly} />
      <polyline points={r.path.map(p => `${X(Math.hypot(p[1], p[2]))},${Y(p[0])}`).join(' ')} fill="none" stroke="#a39d97" strokeWidth={1.4} />
      <Points r={r} hover={hover} onHover={onHover} pos={(lab, lch) => [X(lch[1]), Y(lab[0])]}
        dragFor={st => makeDrag(ref, W, H, (x, y, g) => set(st, ((m.t + h - y) / h) * 100, ((x - m.l) / w) * Cmax, g))}
        keyStep={(st, dx, dy) => set(st, st.lch[0] + dy, st.lch[1] + dx, `key-${keyOf(st)}`)} />
      <text x={m.l + 4} y={m.t + 10} className="axis-title">L*</text><text x={m.l + w} y={H - 10} textAnchor="end" className="axis-title">C*</text>
    </svg>
  );
}

/** Top view: hue × chroma; each color's gamut slice at its own lightness. Drag: around = hue, in/out = chroma. */
export function TopView({r, hover, onHover, onEdit}: {r: Result; onEdit: Edit} & HoverProps) {
  const S = 300, c = S / 2, R = c - 6, band = 16, scale = (R - band - 6) / 110;
  const ref = useRef<SVGSVGElement>(null);
  const ring = useMemo(() => Array.from({length: 72}, (_, i) => {
    const a1 = (i * 5 * Math.PI) / 180, a2 = ((i + 1) * 5 * Math.PI) / 180, r1 = R - band, r2 = R;
    return <path key={i} d={`M${c + r1 * Math.cos(a1)},${c - r1 * Math.sin(a1)} L${c + r2 * Math.cos(a1)},${c - r2 * Math.sin(a1)} A${r2},${r2} 0 0 0 ${c + r2 * Math.cos(a2)},${c - r2 * Math.sin(a2)} L${c + r1 * Math.cos(a2)},${c - r1 * Math.sin(a2)} A${r1},${r1} 0 0 1 ${c + r1 * Math.cos(a1)},${c - r1 * Math.sin(a1)}Z`} fill={labToHex(lchToLab([65, 40, i * 5 + 2.5]))} stroke={labToHex(lchToLab([65, 40, i * 5 + 2.5]))} strokeWidth={0.6} />;
  }), [c, R]);
  const poly = (st: Stop) => Array.from({length: 73}, (_, i) => { const hh = i * 5, C = maxChroma(st.lch[0], hh); return `${c + C * scale * Math.cos((hh * Math.PI) / 180)},${c - C * scale * Math.sin((hh * Math.PI) / 180)}`; }).join(' ');
  const pt = (lab: Vec3): [number, number] => [c + lab[1] * scale, c - lab[2] * scale];
  const set = (st: Stop, a: number, b: number, g: string) => { let hh = (Math.atan2(b, a) * 180) / Math.PI; if (hh < 0) hh += 360; onEdit(st, [st.lch[0], Math.min(Math.hypot(a, b), maxChroma(st.lch[0], hh)), hh], g); };
  return (
    <svg ref={ref} viewBox={`0 0 ${S} ${S}`} className="view" role="group" aria-label="Top view: hue and chroma">
      {ring}
      {[30, 60, 90].map(v => <circle key={v} cx={c} cy={c} r={v * scale} fill="none" stroke="#e6e2dd" />)}
      <Slices r={r} hover={hover} poly={poly} />
      <polyline points={r.path.map(p => pt(p).join(',')).join(' ')} fill="none" stroke="#a39d97" strokeWidth={1.4} />
      <Points r={r} hover={hover} onHover={onHover} pos={lab => pt(lab)}
        dragFor={st => makeDrag(ref, S, S, (x, y, g) => set(st, (x - c) / scale, (c - y) / scale, g))}
        keyStep={(st, dx, dy) => { const hh = st.lch[2] - dx * 2, C = st.lch[1] + dy; onEdit(st, [st.lch[0], Math.min(Math.max(0, C), maxChroma(st.lch[0], hh)), (hh + 360) % 360], `key-${keyOf(st)}`); }} />
    </svg>
  );
}

// ---------- palette in use ----------
function field(x: number, y: number) {
  return 0.55 * Math.exp(-((x - 0.33) ** 2 + (y - 0.42) ** 2) / 0.05) + 0.45 * Math.exp(-((x - 0.74) ** 2 + (y - 0.66) ** 2) / 0.025) + 0.22 * x;
}
function hexPath(cx: number, cy: number, r: number) {
  return Array.from({length: 6}, (_, i) => { const a = (Math.PI / 3) * i + Math.PI / 6; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
}
function grid(W: number, H: number, r: number, noise: number, seed: number) {
  const rand = rng(seed), dx = Math.sqrt(3) * r, dy = 1.5 * r, cells: {x: number; y: number; v: number}[] = [];
  for (let row = 0, y = r; y < H + r; row++, y += dy) for (let x = (row % 2 ? dx / 2 : 0) + dx / 2; x < W + dx / 2; x += dx) cells.push({x, y, v: field(x / W, y / H) + noise * (rand() - 0.5)});
  const lo = Math.min(...cells.map(c => c.v)), hi = Math.max(...cells.map(c => c.v));
  return {cells: cells.map(c => ({...c, v: (c.v - lo) / (hi - lo)})), r};
}
export function InUse({hexes}: {hexes: string[]}) {
  const W = 420, H = 250;
  const fine = useMemo(() => grid(W, H, 7, 0, 1), []), coarse = useMemo(() => grid(W, H, 21, 0.35, 11), []);
  const cls = (v: number) => hexes[Math.min(hexes.length - 1, Math.floor(v * hexes.length))];
  const panel = (g: ReturnType<typeof grid>, title: string, note: string) => (
    <figure>
      <figcaption>{title} <span>{note}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="inuse" preserveAspectRatio="xMidYMid slice">
        {g.cells.map((c, i) => <polygon key={i} points={hexPath(c.x, c.y, g.r + 0.4)} fill={cls(c.v)} />)}
      </svg>
    </figure>
  );
  return <>
    {panel(fine, 'Smooth surface', 'uneven steps show up as false bands')}
    {panel(coarse, 'Regions', 'like a choropleth map')}
  </>;
}
