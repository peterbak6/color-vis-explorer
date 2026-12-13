import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {hexToLab, isHex, labToHex, labToLch, lchToLab} from './core/color.ts';
import {dominantColors, type Dominant} from './core/extract.ts';
import {type Anchor, DEFAULT_SETTINGS, type Endpoint, type Result, type Settings, type Stop, generate, RULES} from './core/palette.ts';
import {PRESETS} from './presets.ts';
import {type Edit, InUse, keyOf, type Key, PaletteStrip, SideView, TopView} from './ui/Charts.tsx';

type Source = {kind: 'preset' | 'image' | 'paste'; label: string; presetId?: string; image?: string; suggestions?: Dominant[]; credit?: {text: string; url: string}};
const f1 = (v: number) => v.toFixed(1);
const preset = PRESETS[0];
const presetSource = (p: (typeof PRESETS)[number]): Source => ({kind: 'preset', presetId: p.id, label: p.title, credit: {text: p.source, url: p.sourceUrl}});

/** Image file → downscaled RGBA → dominant colours (k-means, fixed seed). */
async function readImage(file: File): Promise<{colors: Dominant[]; url: string}> {
  const url = URL.createObjectURL(file);
  const img = new Image(); img.src = url; await img.decode();
  const scale = Math.min(1, 160 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
  const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, c.width, c.height);
  return {colors: dominantColors(ctx.getImageData(0, 0, c.width, c.height).data, 8), url};
}
/** Proposed start from an image: the two colours with the largest share × chroma. */
const startFrom = (colors: Dominant[]) => [...colors].sort((a, b) => b.share * labToLch(hexToLab(b.hex))[1] - a.share * labToLch(hexToLab(a.hex))[1]).slice(0, 2).map(d => ({hex: d.hex}));

type Snap = {anchors: Anchor[]; s: Settings};
const STEP_MIN = 3, STEP_MAX = 15;

/**
 * Undo / redo by stages: every change carries a gesture key; changes with the same key less than a second apart
 * (a drag, a slider run, a color-picker session) form one stage.
 */
function useHistory(initial: Snap) {
  const [cur, setCur] = useState(initial);
  const ref = useRef(cur); ref.current = cur;
  const h = useRef({past: [] as Snap[], future: [] as Snap[], key: '', t: 0});
  const update = useCallback((key: string, fn: (c: Snap) => Snap) => {
    const c = ref.current, H = h.current, now = Date.now();
    if (key !== H.key || now - H.t > 1000) { H.past.push(c); if (H.past.length > 200) H.past.shift(); }
    H.key = key; H.t = now; H.future = [];
    const n = fn(c); ref.current = n; setCur(n);
  }, []);
  const go = useCallback((back: boolean) => {
    const H = h.current, from = back ? H.past : H.future, to = back ? H.future : H.past;
    const n = from.pop(); if (!n) return;
    to.push(ref.current); H.key = ''; ref.current = n; setCur(n);
  }, []);
  return {cur, update, undo: () => go(true), redo: () => go(false), canUndo: h.current.past.length > 0, canRedo: h.current.future.length > 0};
}
const once = () => `once${Math.random()}`;

export default function App() {
  const [src, setSrc] = useState<Source>(presetSource(preset));
  const {cur: {anchors, s}, update, undo, redo, canUndo, canRedo} = useHistory({anchors: preset.anchors, s: DEFAULT_SETTINGS});
  const [hover, setHover] = useState<Key | null>(null);
  const [paste, setPaste] = useState('#fb6246, #e59c1e, #f5de31');
  const [pick, setPick] = useState('#2166ac');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement; if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) return;
      e.preventDefault(); if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const start = (next: Source, a: Anchor[]) => { setSrc(next); update(once(), c => ({anchors: a, s: {...DEFAULT_SETTINGS, steps: c.s.steps}})); setError(''); };
  const loadImage = async (fl: File) => {
    try { const {colors, url} = await readImage(fl); start({kind: 'image', label: fl.name, image: url, suggestions: colors}, startFrom(colors)); }
    catch { setError('Could not read that image. Try a JPEG or PNG.'); }
  };
  const applyPaste = () => {
    const hexes = paste.split(/[\s,;]+/).filter(isHex).map(h => (h.startsWith('#') ? h : '#' + h).toLowerCase());
    if (!hexes.length) { setError('Paste at least one hex color, e.g. #fb6246.'); return; }
    start({kind: 'paste', label: 'Your colors'}, hexes.map(hex => ({hex, exact: true}))); // pasted palettes are measured as they are
  };

  const r = useMemo(() => (anchors.length ? generate(anchors, s) : null), [anchors, s]);
  const setAnchor = (i: number, patch: Partial<Anchor>) => update(once(), c => ({...c, anchors: c.anchors.map((x, j) => (j === i ? {...x, ...patch} : x))}));
  const removeAnchor = (i: number) => { update(once(), c => ({...c, anchors: c.anchors.filter((_, j) => j !== i)})); setHover(null); };
  const addAnchor = (hex: string) => update(once(), c => ({...c, anchors: [...c.anchors, {hex: hex.toLowerCase()}]}));
  const onEdit: Edit = useCallback((st, lch, gesture) => {
    if (st.kind === 'anchor' && st.anchor != null) { const hex = labToHex(lchToLab(lch)); update(gesture, c => ({...c, anchors: c.anchors.map((x, j) => (j === st.anchor ? {...x, hex} : x))})); }
    else { const e: Endpoint = {L: lch[0], C: lch[1], h: lch[2]}; update(gesture, c => ({...c, s: {...c.s, [st.kind]: e}})); }
  }, [update]);
  const setSteps = (n: number) => update('steps', c => ({...c, s: {...c.s, steps: Math.min(STEP_MAX, Math.max(STEP_MIN, Math.round(n) || STEP_MIN))}}));
  const copy = (what: string, text: string) => { navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(''), 1500); }); };
  const hexes = r ? r.swatches.map(x => x.hex) : [];
  const steps = r?.steps ?? s.steps;
  const allPass = !!r && r.checks.monotone && r.checks.even && r.checks.spanOk && r.checks.hue.ok && r.checks.clipped === 0;

  return (
    <>
      <header>
        <div className="brand"><img src={`${import.meta.env.BASE_URL}color.svg`} alt="" width={24} height={24} /><h1>Color Vis Explorer</h1></div>
        <span className="tagline">Perceptually even sequential palettes from your own colors</span>
      </header>
      <div className="workspace">
        <aside>
          <div className="eyebrow">START FROM</div>
          <div className="segments">
            <select className={src.kind === 'preset' ? 'active' : ''} value={src.kind === 'preset' ? src.presetId : ''} aria-label="Color palette"
              onChange={e => { const p = PRESETS.find(x => x.id === e.target.value); if (p) start(presetSource(p), p.anchors); }}>
              {src.kind !== 'preset' && <option value="" disabled>Palette…</option>}
              {PRESETS.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <button type="button" className={src.kind === 'image' ? 'active' : ''} aria-pressed={src.kind === 'image'} onClick={() => setSrc(x => ({...x, kind: 'image'}))}>Image</button>
            <button type="button" className={src.kind === 'paste' ? 'active' : ''} aria-pressed={src.kind === 'paste'} onClick={() => setSrc(x => ({...x, kind: 'paste'}))}>Hex codes</button>
          </div>
          {src.kind === 'image' && <div className="source-box">
            <input type="file" accept="image/*" aria-label="Choose an image" onChange={e => { const fl = e.target.files?.[0]; if (fl) loadImage(fl); }} />
            {src.suggestions && <div className="image-row">
              {src.image && <img className="thumb" src={src.image} alt="Uploaded image" />}
              <div className="chips" title="Colors in the image: click to add">{src.suggestions.map(d => <button key={d.hex} type="button" title={`Add ${d.hex.toUpperCase()} · ${Math.round(d.share * 100)}% of the image`} style={{background: d.hex}} onClick={() => addAnchor(d.hex)} aria-label={`Add ${d.hex}`} />)}</div>
            </div>}
          </div>}
          {src.kind === 'paste' && <div className="source-box">
            <textarea rows={2} value={paste} onChange={e => setPaste(e.target.value)} aria-label="Hex colors" />
            <button type="button" className="small-btn" onClick={applyPaste}>Use these colors</button>
          </div>}
          {error && <span className="reason error">{error}</span>}

          <div className="eyebrow">COLORS <span className="quiet">dark → light · 📌 keeps a color exact</span></div>
          <div className="anchors">
            {r?.stops.map(st => <StopRow key={keyOf(st)} st={st} on={hover === keyOf(st)} onHover={on => setHover(on ? keyOf(st) : null)}
              onAnchor={p => st.anchor != null && setAnchor(st.anchor, p)} onRemove={() => st.anchor != null && removeAnchor(st.anchor)}
              onPick={hex => onEdit(st, labToLch(hexToLab(hex)), `pick-${keyOf(st)}`)} onReset={() => update(once(), c => ({...c, s: {...c.s, [st.kind]: null}}))} canRemove={anchors.length > 1} />)}
            {!anchors.length && <span className="reason">Add a color to start.</span>}
          </div>
          <div className="add-row">
            <input type="color" value={pick} onChange={e => setPick(e.target.value)} aria-label="Pick a color" />
            <span>{pick.toUpperCase()}</span>
            <button type="button" className="small-btn" onClick={() => addAnchor(pick)}>+ Add color</button>
          </div>

          {r && <>
            <div className="eyebrow">CHECKS</div>
            <div className="checks">
              <Check ok={r.checks.monotone} label="Lightness rises at every step" detail={r.checks.monotone ? 'ordered from dark to light' : 'some steps get darker again'} />
              <Check ok={r.checks.even} label={`Even steps (spread ≤ ${RULES.evenSpread})`} detail={`largest ÷ smallest ΔE = ${r.checks.spread.toFixed(2)}`} />
              <Check ok={r.checks.spanOk} label={`Enough contrast (L* span ≥ ${RULES.minSpanL})`} detail={`span ${f1(r.checks.spanL)}`} />
              <Check ok={r.checks.hue.ok} label="Hue keeps one direction" detail={hueDetail(r)} />
              <Check ok={r.checks.clipped === 0} label="Inside the sRGB gamut" detail={r.checks.clipped ? `${r.checks.clipped} step(s) had chroma reduced to fit` : 'no clipping needed'} />
            </div>
          </>}

          <div className="eyebrow">EXPORT {!allPass && <span className="quiet">when all checks are green</span>}</div>
          <div className="export">
            <button type="button" disabled={!allPass} onClick={() => copy('hex', hexes.map(h => h.toUpperCase()).join(', '))}>{copied === 'hex' ? 'Copied' : 'Hex list'}</button>
            <button type="button" disabled={!allPass} onClick={() => copy('css', hexes.map((h, i) => `--palette-${i + 1}: ${h};`).join('\n'))}>{copied === 'css' ? 'Copied' : 'CSS'}</button>
            <button type="button" disabled={!allPass} onClick={() => copy('json', JSON.stringify({colors: hexes, anchors, settings: s}, null, 1))}>{copied === 'json' ? 'Copied' : 'JSON'}</button>
          </div>

          <p className="data-source-link">© 2026 Peter Bak · <a href="https://visualanalytics.co.il" target="_blank" rel="noopener noreferrer">VisualAnalytics</a></p>
        </aside>

        <main>
          {r ? <>
            <div className="chart-heading">
              <div>
                <h2>{r.steps}-step sequential palette from {anchors.length} color{anchors.length > 1 ? 's' : ''}</h2>
                <p>{src.label} · L* {f1(r.swatches[0].lab[0])} → {f1(r.swatches[r.swatches.length - 1].lab[0])} · ΔE between steps {f1(Math.min(...r.deltas))}–{f1(Math.max(...r.deltas))}</p>
              </div>
              <div className="tools">
                <div className="spinner" role="group" aria-label="Number of steps">
                  <span>Steps</span>
                  <button type="button" onClick={() => setSteps(steps - 1)} disabled={steps <= STEP_MIN} aria-label="Fewer steps">−</button>
                  <input type="number" min={STEP_MIN} max={STEP_MAX} value={steps} onChange={e => setSteps(+e.target.value)} aria-label="Steps" />
                  <button type="button" onClick={() => setSteps(steps + 1)} disabled={steps >= STEP_MAX} aria-label="More steps">+</button>
                </div>
                <div className="undo" role="group" aria-label="History">
                  <button type="button" onClick={undo} disabled={!canUndo} title="Undo (⌘Z / Ctrl+Z)" aria-label="Undo">↶</button>
                  <button type="button" onClick={redo} disabled={!canRedo} title="Redo (⇧⌘Z / Ctrl+Shift+Z)" aria-label="Redo">↷</button>
                </div>
              </div>
            </div>
            {r.stepsRaised && <span className="reason raised">Raised to {r.steps} steps: every pinned color needs its own step.</span>}
            <PaletteStrip r={r} hover={hover} onHover={setHover} />
            <div className="grid">
              <figure><figcaption>Top view: hue × chroma <span>drag around for hue, in or out for chroma</span></figcaption><TopView r={r} hover={hover} onHover={setHover} onEdit={onEdit} /></figure>
              <figure><figcaption>Side view: lightness × chroma <span>drag up or down for lightness, sideways for chroma</span></figcaption><SideView r={r} hover={hover} onHover={setHover} onEdit={onEdit} /></figure>
              <InUse hexes={hexes} />
            </div>
            <p className="chart-hint">Your colors shape the path; the steps are spaced evenly along it (ΔE = CIEDE2000). Black outline: your colors and the ends — drag them, or focus and use the arrow keys · white outline: computed steps · tinted area with dotted edge: the sRGB gamut slice of each of your colors · Color-vision check: Chrome DevTools → Rendering → Emulate vision deficiencies{src.credit && <> · Start colors: <a href={src.credit.url} target="_blank" rel="noopener noreferrer">{src.credit.text}</a></>}</p>
          </> : <div className="status">Add a color to start.</div>}
        </main>
      </div>
    </>
  );
}

function hueDetail(r: Result): string {
  const h = r.checks.hue, hx = (i: number) => r.swatches[i].hex.toUpperCase();
  switch (h.kind) {
    case 'grey': return 'no hue: a grey ramp';
    case 'ok': return Math.abs(h.turn) < RULES.hueWobble ? 'one hue throughout' : `turns ${Math.round(Math.abs(h.turn))}° one way, no jumps`;
    case 'turn': return `turns back at ${hx(h.at)}`;
    case 'jump': return `jumps ${Math.round(h.jump)}° from ${hx(h.from)} to ${hx(h.to)}: the path goes through grey`;
  }
}

/** Passing checks stay on one line (detail on hover); failing ones show why. */
function Check({ok, label, detail}: {ok: boolean; label: string; detail: string}) {
  return <div className={`check ${ok ? 'pass' : 'fail'}`} title={detail}><b aria-hidden="true">{ok ? '✓' : '✗'}</b><span>{label}{!ok && <small>{detail}</small>}</span></div>;
}

function StopRow({st, on, onHover, onAnchor, onRemove, onPick, onReset, canRemove}: {
  st: Stop; on: boolean; onHover: (on: boolean) => void; onAnchor: (p: Partial<Anchor>) => void; onRemove: () => void; onPick: (hex: string) => void; onReset: () => void; canRemove: boolean;
}) {
  const isAnchor = st.kind === 'anchor', canPin = isAnchor && !st.isEnd;
  const name = isAnchor ? st.hex.toUpperCase() : `${st.kind === 'dark' ? 'Dark' : 'Light'} end`;
  const where = st.exact ? `step ${st.position}` : `near step ${st.position}, ΔE ${st.nearestDE.toFixed(1)}`;
  const note = !isAnchor ? (st.adjusted ? 'your color' : 'proposed') : st.isEnd ? `${st.position === 1 ? 'dark' : 'light'} end` : '';
  return (
    <div className={`anchor${on ? ' on' : ''}${isAnchor ? '' : ' end'}`} onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <label className="swatch-pick" style={{background: st.hex}} title={isAnchor ? 'Change this color' : 'Pick your own end color'}>
        <input type="color" value={st.hex} onChange={e => onPick(e.target.value)} aria-label={`Change ${name}`} />
      </label>
      <span>{name}
        <small>L* {Math.round(st.lch[0])} · C* {Math.round(st.lch[1])} · {where}{note && ` · ${note}`}</small>
        {st.warnings.map(w => <small key={w} className="warn-text">{w}</small>)}
      </span>
      <div className="pos">
        {canPin
          ? <button type="button" className={`pin${st.exact ? ' on' : ''}`} aria-pressed={st.exact} onClick={() => onAnchor({exact: !st.exact})}
              title={st.exact ? 'Exact: a step equals this color. Click to let it guide the path instead.' : 'Guide: the path bends through this color, the steps stay even. Click to keep it exact.'}>📌</button>
          : <span className="x-spacer" />}
        {isAnchor ? <button type="button" className="x" aria-label={`Remove ${st.hex}`} disabled={!canRemove} onClick={onRemove}>✕</button>
          : st.adjusted ? <button type="button" className="x reset" onClick={onReset} title="Back to the proposed end" aria-label="Reset to the proposed end">↺</button> : <span className="x-spacer" />}
      </div>
    </div>
  );
}
