import {useCallback, useMemo, useState} from 'react';
import {isHex, maxChroma} from './core/color.ts';
import {dominantColors} from './core/extract.ts';
import {type Anchor, type Endpoint, type Settings, asGiven, defaultSettings, describeAnchors, generate, RULES, stepsOf} from './core/palette.ts';
import {PRESETS} from './presets.ts';
import {LProfile, MiniStrip, PaletteStrip, SideView, Wheel} from './ui/Charts.tsx';
import {SpaceExplorer} from './ui/SpaceExplorer.tsx';

type Source = {kind: 'preset' | 'image' | 'paste'; label: string; anchors: Anchor[]; hero?: number; image?: string; credit?: {text: string; url: string}};
const fromPreset = (i = 0): Source => ({kind: 'preset', label: PRESETS[i].title, anchors: PRESETS[i].anchors, hero: PRESETS[i].hero, credit: {text: PRESETS[i].source, url: PRESETS[i].sourceUrl}});
const settingsFor = (src: Source, steps = 9): Settings => { const s = defaultSettings(src.anchors, steps); return src.hero != null ? {...s, hero: src.hero} : s; };
const f1 = (v: number) => v.toFixed(1);

/** Image file → downscaled RGBA → k dominant colours (deterministic). */
async function readImage(file: File, k: number): Promise<{anchors: Anchor[]; url: string}> {
  const url = URL.createObjectURL(file);
  const img = new Image(); img.src = url; await img.decode();
  const scale = Math.min(1, 160 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
  const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0, c.width, c.height);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  return {anchors: dominantColors(data, k).map(d => ({hex: d.hex, share: d.share})), url};
}

export default function App() {
  const [src, setSrc] = useState<Source>(fromPreset());
  const [s, setS] = useState<Settings>(() => settingsFor(fromPreset()));
  const [k, setK] = useState(6);
  const [file, setFile] = useState<File | null>(null);
  const [paste, setPaste] = useState('#fb6246, #e59c1e, #f5de31');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const useSource = useCallback((next: Source) => { setSrc(next); setS(p => settingsFor(next, p.steps)); setError(''); }, []);
  const set = <K extends keyof Settings>(key: K, v: Settings[K]) => setS(p => ({...p, [key]: v}));

  const loadImage = async (fl: File, kk = k) => {
    try { const {anchors, url} = await readImage(fl, kk); useSource({kind: 'image', label: fl.name, anchors, image: url}); }
    catch { setError('Could not read that image. Try a JPEG or PNG.'); }
  };
  const applyPaste = () => {
    const hexes = paste.split(/[\s,;]+/).filter(isHex).map(h => (h.startsWith('#') ? h : '#' + h).toLowerCase());
    if (hexes.length < 1) { setError('Paste at least one hex color, e.g. #fb6246.'); return; }
    useSource({kind: 'paste', label: 'Pasted colors', anchors: hexes.map(hex => ({hex}))});
  };

  const info = useMemo(() => describeAnchors(src.anchors), [src.anchors]);
  const result = useMemo(() => generate(src.anchors, s), [src.anchors, s]);
  const given = useMemo(() => asGiven(src.anchors, s.steps), [src.anchors, s.steps]);
  const {plan: p, swatches, steps, checks} = result;
  const hexes = swatches.map(x => x.hex);

  const copy = (what: string, text: string) => { navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(''), 1500); }); };
  const enabledCount = s.enabled.filter(Boolean).length;
  const title = `${s.steps}-step sequential palette · hero at step ${result.heroStep}`;
  const subtitle = `L* ${f1(swatches[0].lab[0])} → ${f1(swatches[swatches.length - 1].lab[0])} · ΔE2000 steps ${f1(Math.min(...steps))}–${f1(Math.max(...steps))} (spread ${checks.spread.toFixed(2)})`
    + (checks.monotone && checks.even && checks.spanOk ? ' · all checks pass' : ' · see checks below');

  return (
    <>
      <header>
        <div className="brand"><img src={`${import.meta.env.BASE_URL}color.svg`} alt="" width={27} height={27} /><h1>Color Vis Explorer</h1></div>
        <span className="tagline">Perceptually even sequential palettes from your own colors</span>
      </header>
      <div className="workspace">
        <aside>
          <div className="eyebrow">SOURCE</div>
          <fieldset>
            <div className="segments">
              {(['preset', 'image', 'paste'] as const).map(kind => (
                <button key={kind} type="button" className={src.kind === kind ? 'active' : ''} aria-pressed={src.kind === kind}
                  onClick={() => (kind === 'preset' ? useSource(fromPreset()) : kind === 'image' ? (file ? loadImage(file) : setSrc(x => ({...x, kind: 'image'}))) : setSrc(x => ({...x, kind: 'paste'})))}>
                  {kind === 'preset' ? 'Salmon' : kind === 'image' ? 'Image' : 'Hex codes'}
                </button>
              ))}
            </div>
            {src.kind === 'image' && <div className="source-box">
              <input type="file" accept="image/*" aria-label="Choose an image" onChange={e => { const fl = e.target.files?.[0]; if (fl) { setFile(fl); loadImage(fl); } }} />
              {src.image && <img className="thumb" src={src.image} alt="Uploaded image" />}
              <label className="slider-control">Dominant colors <output>{k}</output>
                <input type="range" min={3} max={8} step={1} value={k} onChange={e => { const v = +e.target.value; setK(v); if (file) loadImage(file, v); }} aria-label="Number of dominant colors" />
              </label>
              <span className="reason">k-means in OKLab with a fixed seed: the same image always gives the same colors.</span>
            </div>}
            {src.kind === 'paste' && <div className="source-box">
              <textarea rows={3} value={paste} onChange={e => setPaste(e.target.value)} aria-label="Hex colors" />
              <button type="button" className="small-btn" onClick={applyPaste}>Use these colors</button>
            </div>}
            {error && <span className="reason error">{error}</span>}
          </fieldset>

          <div className="eyebrow">ANCHORS <span className="quiet">{enabledCount} of {info.length} used</span></div>
          <fieldset>
            <div className="anchors">
              {info.map(a => {
                const dropped = p.dropped.some(d => d.index === a.index);
                const isHero = s.hero === a.index;
                return (
                  <div key={a.index} className={`anchor${s.enabled[a.index] ? '' : ' off'}${isHero ? ' is-hero' : ''}`}>
                    <input type="checkbox" checked={s.enabled[a.index] || isHero} disabled={isHero} aria-label={`Use ${a.hex}`}
                      onChange={e => set('enabled', s.enabled.map((v, i) => (i === a.index ? e.target.checked : v)))} />
                    <i style={{background: a.hex}} />
                    <span>{a.hex.toUpperCase()}<small>L* {Math.round(a.lch[0])} · C* {Math.round(a.lch[1])}{a.share != null ? ` · ${Math.round(a.share * 100)}%` : ''}
                      {a.neutral ? ' · neutral' : dropped && s.enabled[a.index] ? ' · off-path' : ''}</small></span>
                    <button type="button" className={`hero-btn${isHero ? ' active' : ''}`} aria-pressed={isHero} onClick={() => setS(x => ({...x, hero: a.index, enabled: x.enabled.map((v, i) => (i === a.index ? true : v)), dark: null, light: null}))}>hero</button>
                  </div>
                );
              })}
            </div>
            <span className="reason">Neutral colors (C* &lt; {RULES.neutralChroma}) start unchecked. "Off-path": its hue does not lie between the hero and the end, so it would bend the ramp; it is skipped.</span>
          </fieldset>

          <div className="eyebrow">PALETTE</div>
          <label className="slider-control">Steps <output>{s.steps}</output>
            <input type="range" min={3} max={15} step={1} value={s.steps} onChange={e => setS(x => ({...x, steps: +e.target.value, heroStep: x.heroStep && Math.min(x.heroStep, +e.target.value)}))} aria-label="Number of steps" />
          </label>
          <fieldset className="hero-pos">
            <legend>Hero position</legend>
            <div className="segments">
              <button type="button" className={s.heroStep == null ? 'active' : ''} aria-pressed={s.heroStep == null} onClick={() => set('heroStep', null)}>Computed</button>
              <button type="button" className={s.heroStep != null ? 'active' : ''} aria-pressed={s.heroStep != null} onClick={() => set('heroStep', result.heroStep)}>Fixed</button>
            </div>
            {s.heroStep != null
              ? <label className="slider-control">Hero at step <output>{s.heroStep}</output><input type="range" min={1} max={s.steps} step={1} value={s.heroStep} onChange={e => set('heroStep', +e.target.value)} aria-label="Hero step" /></label>
              : <span className="reason">From the perceptual length of the two segments (step {result.heroStepAuto}). Fixing it makes the two sides' steps unequal.</span>}
          </fieldset>

          <EndpointControls title="Dark end" e={p.darkEnd} proposed={p.darkProposed} custom={s.dark != null} onChange={v => set('dark', v)} onReset={() => set('dark', null)} />
          <EndpointControls title="Light end" e={p.lightEnd} proposed={p.lightProposed} custom={s.light != null} onChange={v => set('light', v)} onReset={() => set('light', null)} />
          <button type="button" className="small-btn wide" onClick={() => setS(x => ({...settingsFor(src, x.steps)}))}>Reset everything to the proposal</button>

          <p className="panel-foot">The algorithm proposes; you decide. The same colors and the same choices always give the same palette.</p>
          <p className="data-source-link">© 2026 Peter Bak · <a href="https://visualanalytics.co.il" target="_blank" rel="noopener noreferrer">VisualAnalytics</a></p>
        </aside>

        <main>
          <section className="chart-card">
            <div className="chart-heading">
              <div><h2>{title}</h2><p>{subtitle}</p></div>
              <span>{src.label}</span>
            </div>
            <PaletteStrip swatches={swatches} steps={steps} />
            <div className="views">
              <figure><figcaption>Lightness L* per step <span><i className="k k-ours" /> generated <i className="k k-given" /> source as given</span></figcaption>
                <LProfile series={[{label: 'given', L: given.map(x => x.lab[0]), color: '#b8b2ab', dash: true}, {label: 'generated', L: swatches.map(x => x.lab[0]), color: '#0B7A75', dots: true}]} />
              </figure>
              <figure><figcaption>Side view L* × C* <span>drag the dark and light ends</span></figcaption>
                <SideView result={result} onDark={v => set('dark', v)} onLight={v => set('light', v)} />
              </figure>
              <figure className="narrow"><figcaption>Top view: hue × chroma</figcaption><Wheel swatches={swatches} /></figure>
            </div>
            <div className="checks">
              <Check ok={checks.monotone} label="Lightness rises at every step" detail={checks.monotone ? 'ordered from dark to light' : 'some steps get darker again'} />
              <Check ok={checks.even} label={`Even steps (spread ≤ ${RULES.evenSpread})`} detail={`largest ÷ smallest ΔE2000 = ${checks.spread.toFixed(2)}`} />
              <Check ok={checks.spanOk} label={`Enough contrast (L* span ≥ ${RULES.minSpanL})`} detail={`span ${f1(checks.spanL)}`} />
              <Check ok={checks.clipped === 0} label="Inside the sRGB gamut" detail={checks.clipped ? `${checks.clipped} step(s) had chroma reduced to fit` : 'no clipping needed'} warn />
            </div>
            <div className="given">
              <div><b>Source as given</b><small> the colors in their listed order, interpolated in CIELAB · steps {f1(Math.min(...stepsOf(given)))}–{f1(Math.max(...stepsOf(given)))} ΔE2000</small></div>
              <MiniStrip hexes={given.map(x => x.hex)} />
            </div>
            <div className="export">
              <span>Export</span>
              <button type="button" onClick={() => copy('hex', hexes.map(h => h.toUpperCase()).join(', '))}>{copied === 'hex' ? 'Copied' : 'Hex list'}</button>
              <button type="button" onClick={() => copy('css', hexes.map((h, i) => `--palette-${i + 1}: ${h};`).join('\n'))}>{copied === 'css' ? 'Copied' : 'CSS variables'}</button>
              <button type="button" onClick={() => copy('json', JSON.stringify({colors: hexes, hero: result.heroStep, source: src.anchors.map(a => a.hex), settings: s}, null, 1))}>{copied === 'json' ? 'Copied' : 'JSON (with settings)'}</button>
            </div>
            <SpaceExplorer first={hexes[0]} hero={p.hero.hex.toLowerCase()} last={hexes[hexes.length - 1]} n={s.steps} heroStep={result.heroStep} palette={hexes} spread={checks.spread} />
            <p className="chart-hint">Hover a swatch for its values · Drag (or focus and use arrow keys on) the dark and light ends · Check the result in Chrome DevTools: Cmd/Ctrl+Shift+P → "Show Rendering" → Emulate vision deficiencies</p>
          </section>
          <footer>
            <span>{src.credit ? <>Source colors: <a href={src.credit.url} target="_blank" rel="noopener noreferrer">{src.credit.text}</a> · </> : null}Method: image-anchored perceptual sequential palettes (VisualAnalytics course, 2026): CIELAB path, CIEDE2000 spacing, chroma-only gamut mapping.</span>
          </footer>
        </main>
      </div>
    </>
  );
}

function Check({ok, label, detail, warn}: {ok: boolean; label: string; detail: string; warn?: boolean}) {
  return <div className={`check ${ok ? 'pass' : warn ? 'warn' : 'fail'}`}><b aria-hidden="true">{ok ? '✓' : warn ? '!' : '✗'}</b><span>{label}<small>{detail}</small></span></div>;
}

function EndpointControls({title, e, proposed, custom, onChange, onReset}: {title: string; e: Endpoint; proposed: Endpoint; custom: boolean; onChange: (e: Endpoint) => void; onReset: () => void}) {
  const cmax = maxChroma(e.L, e.h);
  return (
    <fieldset className="endpoint">
      <legend>{title} <span className="quiet">{custom ? 'adjusted' : 'proposed'}</span>{custom && <button type="button" className="link-btn" onClick={onReset}>reset</button>}</legend>
      <label className="slider-control">L* <output>{f1(e.L)}</output><input type="range" min={0} max={100} step={0.5} value={e.L} onChange={v => onChange({...e, L: +v.target.value})} aria-label={`${title} lightness`} /></label>
      <label className="slider-control">C* <output>{f1(e.C)} <small>max {f1(cmax)}</small></output><input type="range" min={0} max={Math.max(1, Math.ceil(cmax))} step={0.5} value={Math.min(e.C, cmax)} onChange={v => onChange({...e, C: +v.target.value})} aria-label={`${title} chroma`} /></label>
      <label className="slider-control">Hue <output>{Math.round(e.h)}°</output><input type="range" min={Math.round(proposed.h) - 30} max={Math.round(proposed.h) + 30} step={1} value={Math.round(e.h)} onChange={v => onChange({...e, h: (+v.target.value + 360) % 360})} aria-label={`${title} hue`} /></label>
    </fieldset>
  );
}
