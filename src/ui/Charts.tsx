import {useRef} from 'react';
import {type Vec3, labToHex, lchToLab, maxChroma} from '../core/color.ts';
import type {Endpoint, Result, Swatch} from '../core/palette.ts';

const fmt = (v: number, d = 1) => v.toFixed(d);

/** Palette strip: swatches, hex labels, ΔE2000 between neighbours; the hero is outlined. */
export function PaletteStrip({swatches, steps}: {swatches: Swatch[]; steps: number[]}) {
  return (
    <div className="strip" role="list" aria-label="Generated palette">
      {swatches.map((s, i) => (
        <div key={i} className={`sw${s.isHero ? ' hero' : ''}`} role="listitem" title={`${s.hex.toUpperCase()} · L* ${fmt(s.lab[0])} · C* ${fmt(s.lch[1])} · h ${fmt(s.lch[2], 0)}°${s.clipped ? ' · chroma reduced to fit sRGB' : ''}`}>
          <i style={{background: s.hex}} />
          <b>{s.hex.toUpperCase()}</b>
          <small>{s.isHero ? 'hero' : `L* ${fmt(s.lab[0], 0)}`}{s.clipped ? ' ·' : ''}</small>
          {i < steps.length && <em className="de" aria-label={`ΔE2000 to next ${fmt(steps[i])}`}>ΔE {fmt(steps[i])}</em>}
        </div>
      ))}
    </div>
  );
}

/** Small read-only strip (source as given, explorer rows). */
export function MiniStrip({hexes, outline}: {hexes: string[]; outline?: number}) {
  return <div className="mini-strip">{hexes.map((h, i) => <i key={i} style={{background: h, outline: i === outline ? '2px solid #373335' : undefined}} title={h.toUpperCase()} />)}</div>;
}

/** Perceived lightness per step: the generated palette and the source as given. */
export function LProfile({series, width = 360, height = 230}: {series: {label: string; L: number[]; color: string; dash?: boolean; dots?: boolean}[]; width?: number; height?: number}) {
  const m = {l: 34, r: 10, t: 14, b: 28}, w = width - m.l - m.r, h = height - m.t - m.b;
  const Y = (v: number) => m.t + h - (v / 100) * h;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Lightness profile">
      {[0, 25, 50, 75, 100].map(v => <g key={v}><line x1={m.l} x2={m.l + w} y1={Y(v)} y2={Y(v)} stroke="#eeebe7" /><text x={m.l - 6} y={Y(v) + 4} textAnchor="end">{v}</text></g>)}
      <text x={m.l} y={height - 6}>first step</text><text x={m.l + w} y={height - 6} textAnchor="end">last step</text>
      {series.map(s => {
        const X = (i: number) => m.l + (s.L.length === 1 ? 0 : (i / (s.L.length - 1)) * w);
        return <g key={s.label}>
          <polyline points={s.L.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={s.dash ? 1.6 : 2.4} strokeDasharray={s.dash ? '5 4' : undefined} />
          {s.dots && s.L.map((v, i) => <circle key={i} cx={X(i)} cy={Y(v)} r={3.2} fill={s.color} stroke="white" />)}
        </g>;
      })}
      <text x={m.l + 4} y={m.t + 10} className="axis-title">L*</text>
    </svg>
  );
}

/** Side view L* × C*: gamut boundaries at the endpoint hues, the path, and draggable dark and light ends. */
export function SideView({result, onDark, onLight, width = 360, height = 300}: {result: Result; onDark: (e: Endpoint) => void; onLight: (e: Endpoint) => void; width?: number; height?: number}) {
  const m = {l: 34, r: 12, t: 12, b: 30}, w = width - m.l - m.r, h = height - m.t - m.b, Cmax = 110;
  const X = (c: number) => m.l + (c / Cmax) * w, Y = (L: number) => m.t + h - (L / 100) * h;
  const svgRef = useRef<SVGSVGElement>(null);
  const {darkEnd, lightEnd, hero} = result.plan;
  const boundary = (hue: number) => {
    const pts: string[] = [`${X(0)},${Y(0)}`];
    for (let L = 1; L <= 99; L += 2) pts.push(`${X(maxChroma(L, hue))},${Y(L)}`);
    pts.push(`${X(0)},${Y(100)}`);
    return pts.join(' ');
  };
  const drag = (which: 'dark' | 'light') => (ev: React.PointerEvent) => {
    const svg = svgRef.current!; (ev.target as Element).setPointerCapture(ev.pointerId);
    const move = (e: PointerEvent) => {
      const r = svg.getBoundingClientRect(), sx = width / r.width, sy = height / r.height;
      const C = Math.max(0, (((e.clientX - r.left) * sx - m.l) / w) * Cmax), L = Math.min(100, Math.max(0, ((m.t + h - (e.clientY - r.top) * sy) / h) * 100));
      const end = which === 'dark' ? darkEnd : lightEnd;
      (which === 'dark' ? onDark : onLight)({L, C: Math.min(C, maxChroma(L, end.h)), h: end.h});
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const key = (which: 'dark' | 'light') => (e: React.KeyboardEvent) => {
    const end = which === 'dark' ? darkEnd : lightEnd, d = e.shiftKey ? 5 : 1;
    const nx = {ArrowUp: [0, d], ArrowDown: [0, -d], ArrowRight: [d, 0], ArrowLeft: [-d, 0]}[e.key];
    if (!nx) return; e.preventDefault();
    const L = end.L + nx[1], C = Math.max(0, end.C + nx[0]);
    (which === 'dark' ? onDark : onLight)({L, C: Math.min(C, maxChroma(L, end.h)), h: end.h});
  };
  const handle = (which: 'dark' | 'light', e: Endpoint) => (
    <g className="handle" tabIndex={0} role="slider" aria-label={`${which} end: L* ${fmt(e.L)}, C* ${fmt(e.C)}. Arrow keys move it.`} aria-valuenow={Math.round(e.L)} onPointerDown={drag(which)} onKeyDown={key(which)}>
      <circle cx={X(e.C)} cy={Y(e.L)} r={13} fill={labToHex(lchToLab([e.L, e.C, e.h]))} stroke="#373335" strokeWidth={2.5} />
      <text x={X(e.C) + 18} y={Y(e.L) + 4} className="handle-label">{which === 'dark' ? 'dark end' : 'light end'}</text>
    </g>
  );
  return (
    <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Endpoint editor: lightness versus chroma" className="side-view">
      {[0, 25, 50, 75, 100].map(v => <g key={v}><line x1={m.l} x2={m.l + w} y1={Y(v)} y2={Y(v)} stroke="#eeebe7" /><text x={m.l - 6} y={Y(v) + 4} textAnchor="end">{v}</text></g>)}
      {[0, 50, 100].map(c => <text key={c} x={X(c)} y={height - 10} textAnchor="middle">{c}</text>)}
      <polygon points={boundary(darkEnd.h)} fill="#e3f1f0" stroke="#9cc9c5" />
      <polygon points={boundary(lightEnd.h)} fill="none" stroke="#9cc9c5" strokeDasharray="4 3" />
      <polyline points={result.path.map(p => { const c = Math.hypot(p[1], p[2]); return `${X(c)},${Y(p[0])}`; }).join(' ')} fill="none" stroke="#827c76" strokeWidth={1.5} />
      {result.swatches.map((s, i) => <circle key={i} cx={X(s.lch[1])} cy={Y(s.lab[0])} r={s.isHero ? 8 : 5} fill={s.hex} stroke={s.isHero ? '#373335' : 'white'} strokeWidth={s.isHero ? 2.5 : 1.2} />)}
      <text x={X(hero.lch[1]) + 12} y={Y(hero.lch[0]) + 4} className="handle-label">hero</text>
      {handle('dark', darkEnd)}{handle('light', lightEnd)}
      <text x={m.l + 4} y={m.t + 10} className="axis-title">L*</text><text x={m.l + w} y={height - 10} textAnchor="end" className="axis-title">C*</text>
    </svg>
  );
}

/** Top view: hue angle × chroma, with a reference hue ring. */
export function Wheel({swatches, size = 260}: {swatches: Swatch[]; size?: number}) {
  const c = size / 2, R = c - 18, scale = (R - 14) / 100;
  const ring = Array.from({length: 60}, (_, i) => {
    const a1 = (i * 6 * Math.PI) / 180, a2 = ((i + 1) * 6 * Math.PI) / 180, r1 = R - 8, r2 = R;
    const col = labToHex(lchToLab([65, 40, i * 6 + 3]));
    return <path key={i} d={`M${c + r1 * Math.cos(a1)},${c - r1 * Math.sin(a1)} L${c + r2 * Math.cos(a1)},${c - r2 * Math.sin(a1)} A${r2},${r2} 0 0 0 ${c + r2 * Math.cos(a2)},${c - r2 * Math.sin(a2)} L${c + r1 * Math.cos(a2)},${c - r1 * Math.sin(a2)} A${r1},${r1} 0 0 1 ${c + r1 * Math.cos(a1)},${c - r1 * Math.sin(a1)}Z`} fill={col} />;
  });
  const pt = (lab: Vec3) => [c + lab[1] * scale, c - lab[2] * scale];
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Hue and chroma of each step">
      {ring}
      {[25, 50, 75].map(r => <circle key={r} cx={c} cy={c} r={r * scale} fill="none" stroke="#e6e2dd" />)}
      <polyline points={swatches.map(s => pt(s.lab).join(',')).join(' ')} fill="none" stroke="#827c76" strokeWidth={1.4} />
      {swatches.map((s, i) => { const [x, y] = pt(s.lab); return <circle key={i} cx={x} cy={y} r={s.isHero ? 7.5 : 5} fill={s.hex} stroke={s.isHero ? '#373335' : 'white'} strokeWidth={s.isHero ? 2.2 : 1} />; })}
    </svg>
  );
}

export function Sparkline({L, width = 150, height = 34}: {L: number[]; width?: number; height?: number}) {
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="spark" aria-hidden="true">
      <rect width={width} height={height} fill="#faf9f7" />
      <polyline points={L.map((v, i) => `${(i / (L.length - 1)) * width},${height - (v / 100) * height}`).join(' ')} fill="none" stroke="#0B7A75" strokeWidth={1.8} />
    </svg>
  );
}
