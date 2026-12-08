import { useEffect, useRef, useState } from 'preact/hooks';
import type { OutputMode, Quad } from '../../src/engine/types';
import { pickImage } from './camera';
import { EngineClient, type ProcessResult } from './engineClient';

declare const __BUILD__: string;
const engine = new EngineClient();

type Screen =
  | { kind: 'start' }
  | { kind: 'processing'; label: string }
  | { kind: 'adjust'; bitmap: ImageBitmap; quad: Quad; detected: boolean; source: string; t0: number }
  | { kind: 'result'; result: ProcessResult; source: string; totalMs: number };

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'start' });
  const [error, setError] = useState<string | null>(null);
  const [engineVersion, setEngineVersion] = useState<string | null>(null);
  const [mode, setMode] = useState<OutputMode>(() => (localStorage.getItem('doceye.mode') as OutputMode) ?? 'auto');

  useEffect(() => { engine.ready.then(setEngineVersion).catch((e) => setError(`Scanner failed to load: ${e.message}`)); }, []);

  // Detect once on the full image, then stop: the user checks the corners.
  async function open(native: boolean) {
    setError(null);
    const bitmap = await pickImage(native);
    if (!bitmap) return;
    const t0 = performance.now();
    const source = `${native ? 'camera' : 'library'} ${bitmap.width}×${bitmap.height}`;
    setScreen({ kind: 'processing', label: 'Finding the page…' });
    let quad: Quad | null = null;
    try { quad = await engine.detectStill(await createImageBitmap(bitmap)); } catch { /* default frame below */ }
    const W = bitmap.width, H = bitmap.height, m = 0.06;
    const fallback: Quad = [{ x: W * m, y: H * m }, { x: W * (1 - m), y: H * m }, { x: W * (1 - m), y: H * (1 - m) }, { x: W * m, y: H * (1 - m) }];
    setScreen({ kind: 'adjust', bitmap, quad: quad ?? fallback, detected: !!quad, source, t0 });
  }

  async function scan(bitmap: ImageBitmap, quad: Quad, source: string, t0: number) {
    setScreen({ kind: 'processing', label: 'Scanning…' });
    try {
      const result = await engine.process(bitmap, mode, quad);
      setScreen({ kind: 'result', result, source, totalMs: performance.now() - t0 });
    } catch (e: any) {
      setError(`Processing failed: ${e.message}`);
      setScreen({ kind: 'start' });
    }
  }

  if (screen.kind === 'processing') return <div class="center"><div class="spinner" /><p>{screen.label}</p></div>;
  if (screen.kind === 'adjust') return <Adjust {...screen} onBack={() => { screen.bitmap.close(); setScreen({ kind: 'start' }); }} onScan={(q) => scan(screen.bitmap, q, screen.source, screen.t0)} />;
  if (screen.kind === 'result') return <Result {...screen} onBack={() => setScreen({ kind: 'start' })} />;

  return (
    <div class="start">
      <h1>DocEye</h1>
      <p class="dim">Free, private scanner. Nothing leaves your phone.</p>
      <div class="choices">
        <button class="primary big" disabled={!engineVersion} onClick={() => open(true)}>Take a photo</button>
        <button class="side big" disabled={!engineVersion} onClick={() => open(false)}>Choose from library</button>
      </div>
      <label class="mode">Output
        <select value={mode} onChange={(e) => { const v = (e.target as HTMLSelectElement).value as OutputMode; setMode(v); localStorage.setItem('doceye.mode', v); }}>
          <option value="auto">Auto</option><option value="color">Colour</option><option value="gray">Greyscale</option><option value="bw">B&amp;W</option>
        </select>
      </label>
      {error && <p class="error">{error}</p>}
      <div class="build">{engineVersion ? `engine ${engineVersion} · build ${__BUILD__}` : 'Loading scanner…'}</div>
    </div>
  );
}

/** Photo with the detected outline; corners can be dragged before scanning. */
function Adjust({ bitmap, quad: initial, detected, onBack, onScan }: { bitmap: ImageBitmap; quad: Quad; detected: boolean; onBack: () => void; onScan: (q: Quad) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [quad, setQuad] = useState<Quad>(initial);
  const [box, setBox] = useState({ w: 1, h: 1 });
  const drag = useRef<number | null>(null);
  useEffect(() => {
    const c = canvasRef.current!;
    const s = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    c.width = Math.round(bitmap.width * s); c.height = Math.round(bitmap.height * s);
    c.getContext('2d')!.drawImage(bitmap, 0, 0, c.width, c.height);
    const ro = new ResizeObserver(() => setBox({ w: c.clientWidth, h: c.clientHeight }));
    ro.observe(c);
    return () => ro.disconnect();
  }, [bitmap]);
  const k = box.w / bitmap.width; // image px -> screen px
  const toImg = (e: PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(bitmap.width, (e.clientX - r.left) / k)), y: Math.max(0, Math.min(bitmap.height, (e.clientY - r.top) / k)) };
  };
  const onDown = (e: PointerEvent) => {
    const p = toImg(e);
    let best = -1, bd = Infinity;
    quad.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.y - p.y) * k; if (d < bd) { bd = d; best = i; } });
    if (bd < 60) { drag.current = best; (e.target as Element).setPointerCapture(e.pointerId); }
  };
  const onMove = (e: PointerEvent) => {
    if (drag.current === null) return;
    const p = toImg(e), i = drag.current;
    setQuad((q) => q.map((v, j) => (j === i ? p : v)) as Quad);
  };
  const onUp = () => { drag.current = null; };
  const pts = quad.map((q) => `${q.x * k},${q.y * k}`).join(' ');
  return (
    <div class="result">
      <div class="preview">
        <div class="adjust">
          <canvas ref={canvasRef} />
          <svg class="handles" viewBox={`0 0 ${box.w} ${box.h}`} onPointerDown={onDown as any} onPointerMove={onMove as any} onPointerUp={onUp} onPointerCancel={onUp}>
            <polygon points={pts} fill="rgba(74,222,128,0.15)" stroke="#4ade80" stroke-width="2" />
            {quad.map((q) => <circle cx={q.x * k} cy={q.y * k} r="14" fill="rgba(0,0,0,0.35)" stroke="#fff" stroke-width="3" />)}
          </svg>
        </div>
      </div>
      <div class="meta">{detected ? 'Drag a corner to adjust, or tap Scan' : 'Page not found: drag the corners to the page'}</div>
      <div class="bottom">
        <button class="side" onClick={onBack}>Retake</button>
        <button class="primary" onClick={() => onScan(quad)}>Scan</button>
      </div>
    </div>
  );
}

function Result({ result, source, totalMs, onBack }: { result: ProcessResult; source: string; totalMs: number; onBack: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvasRef.current!;
    c.width = result.image.width;
    c.height = result.image.height;
    c.getContext('2d')!.putImageData(result.image, 0, 0);
  }, [result]);

  async function save() {
    const c = canvasRef.current!;
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.9));
    const name = `scan-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`;
    const file = new File([blob], name, { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch { /* cancelled */ }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  const pg = result.page;
  return (
    <div class="result">
      <div class="preview"><canvas ref={canvasRef} /></div>
      <div class="meta">
        {pg.standard ?? `${Math.round(pg.widthMm)}×${Math.round(pg.heightMm)} mm`} · {pg.dpi} DPI · {result.mode} · {result.detected ? 'page found' : 'page not found, full photo used'}
        <br />
        <span class="dim">source: {source} · processing {(result.ms / 1000).toFixed(1)} s · total {(totalMs / 1000).toFixed(1)} s</span>
      </div>
      <div class="bottom">
        <button class="side" onClick={onBack}>New scan</button>
        <button class="primary" onClick={save}>Save image</button>
      </div>
    </div>
  );
}
