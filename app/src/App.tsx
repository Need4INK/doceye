import { useEffect, useRef, useState } from 'preact/hooks';
import { CaptureTracker, type Hint } from '../../src/capture/tracker';
import type { OutputMode, Quad } from '../../src/engine/types';
import { Camera, pickImage, type CameraInfo } from './camera';
import { EngineClient, type ProcessResult } from './engineClient';

declare const __BUILD__: string;
const engine = new EngineClient();

const HINTS: Record<Hint, string> = {
  searching: 'Point at a document',
  'move-closer': 'Move closer',
  'fit-page': 'Fit the whole page in view',
  'too-dark': 'More light needed',
  'hold-steady': 'Hold steady',
  ready: 'Capturing',
  captured: 'Captured. Show the next page',
};

type Screen =
  | { kind: 'camera' }
  | { kind: 'processing'; label: string }
  | { kind: 'adjust'; bitmap: ImageBitmap; quad: Quad; detected: boolean; source: string; t0: number }
  | { kind: 'result'; result: ProcessResult; source: string; totalMs: number };

/** Exponential smoothing of the live outline so it does not jitter. */
function smoothQuad(prev: Quad | null, next: Quad | null, a = 0.3): Quad | null {
  if (!next) return null;
  if (!prev) return next;
  const far = next.some((p, i) => Math.hypot(p.x - prev[i].x, p.y - prev[i].y) > 60);
  if (far) return next;
  return next.map((p, i) => ({ x: prev[i].x + a * (p.x - prev[i].x), y: prev[i].y + a * (p.y - prev[i].y) })) as Quad;
}

export function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<Camera | null>(null);
  const trackerRef = useRef(new CaptureTracker());
  const busyRef = useRef(false);
  const [screen, setScreen] = useState<Screen>({ kind: 'camera' });
  const [camInfo, setCamInfo] = useState<CameraInfo | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [engineVersion, setEngineVersion] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<{ quad: Quad | null; hint: Hint; progress: number; frameW: number; frameH: number; ms: number }>({ quad: null, hint: 'searching', progress: 0, frameW: 1, frameH: 1, ms: 0 });
  // Live guide (outline + auto-capture) is optional; default is a plain camera.
  const [auto, setAuto] = useState(() => localStorage.getItem('doceye.guide') === 'on');
  const smoothRef = useRef<Quad | null>(null);
  const [mode, setMode] = useState<OutputMode>('auto');
  const autoRef = useRef(auto);
  autoRef.current = auto;

  useEffect(() => { engine.ready.then(setEngineVersion).catch((e) => setCamError(`Engine failed to load: ${e.message}`)); }, []);

  // Start the camera on the camera screen; stop it elsewhere.
  useEffect(() => {
    if (screen.kind !== 'camera' || !videoRef.current) return;
    const cam = new Camera(videoRef.current);
    camRef.current = cam;
    let alive = true;
    trackerRef.current.reset();
    cam.start().then(setCamInfo).catch((e) => setCamError(e?.name === 'NotAllowedError' ? 'Camera permission was denied.' : `Camera unavailable: ${e?.message ?? e}`));
    const loop = async () => {
      if (!alive) return;
      if (!autoRef.current) { smoothRef.current = null; setOverlay((o) => (o.quad ? { ...o, quad: null, progress: 0 } : o)); setTimeout(loop, 250); return; }
      if (!busyRef.current) {
        const frame = cam.grabPreview(640);
        if (frame) {
          const fw = frame.width, fh = frame.height;
          try {
            const r = await engine.detect(frame);
            if (!alive) return;
            const out = trackerRef.current.push({ quad: r.quad, frameW: fw, frameH: fh, sharpness: r.sharpness, brightness: r.brightness, t: performance.now() });
            smoothRef.current = smoothQuad(smoothRef.current, out.quad);
            setOverlay({ quad: smoothRef.current, hint: out.hint, progress: out.progress, frameW: fw, frameH: fh, ms: r.ms });
            if (out.capture && autoRef.current) await doCapture();
          } catch { /* engine still loading */ }
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return () => { alive = false; cam.stop(); };
  }, [screen.kind]);

  // Detect on the full-resolution still, then let the user check the corners.
  async function finish(bitmap: ImageBitmap, source: string, t0: number) {
    setScreen({ kind: 'processing', label: 'Finding the page…' });
    let quad: Quad | null = null;
    try { quad = await engine.detectStill(await createImageBitmap(bitmap)); } catch { /* fall back to a default frame */ }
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
      alert(`Processing failed: ${e.message}`);
      setScreen({ kind: 'camera' });
    }
  }

  async function doCapture() {
    const cam = camRef.current;
    if (!cam || busyRef.current) return;
    busyRef.current = true;
    const t0 = performance.now();
    try {
      stageRef.current?.classList.add('flash');
      const { bitmap, source } = await cam.capture();
      trackerRef.current.markCaptured(null);
      await finish(bitmap, `${source} ${bitmap.width}×${bitmap.height}`, t0);
    } finally {
      busyRef.current = false;
      stageRef.current?.classList.remove('flash');
    }
  }

  async function importImage(native: boolean) {
    const bm = await pickImage(native);
    if (bm) await finish(bm, `${native ? 'camera app' : 'imported'} ${bm.width}×${bm.height}`, performance.now());
  }

  if (screen.kind === 'processing') return <div class="center"><div class="spinner" /><p>{screen.label}</p></div>;
  if (screen.kind === 'adjust') return <Adjust {...screen} onBack={() => { screen.bitmap.close(); setScreen({ kind: 'camera' }); }} onScan={(q) => scan(screen.bitmap, q, screen.source, screen.t0)} />;
  if (screen.kind === 'result') return <Result {...screen} onBack={() => setScreen({ kind: 'camera' })} />;

  return (
    <div class="camera" ref={stageRef}>
      <video ref={videoRef} playsInline muted autoPlay />
      <Overlay {...overlay} video={videoRef.current} stage={stageRef.current} />
      <div class="hint">{camError ?? (!engineVersion ? 'Loading scanner…' : auto ? HINTS[overlay.hint] : 'Fit the page in view and tap the button')}</div>
      <div class="bottom">
        <button class="side" onClick={() => importImage(false)} aria-label="Import a photo">Import</button>
        <button class="shutter" onClick={doCapture} aria-label="Capture" disabled={!camInfo}>
          <svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="none" stroke="white" stroke-width="5" /><circle cx="40" cy="40" r="27" fill="white" /><circle cx="40" cy="40" r="34" fill="none" stroke="#4ade80" stroke-width="5" stroke-dasharray={`${overlay.progress * 213.6} 213.6`} transform="rotate(-90 40 40)" /></svg>
        </button>
        <button class={`side ${auto ? 'on' : ''}`} onClick={() => { setAuto(!auto); localStorage.setItem('doceye.guide', auto ? 'off' : 'on'); }}>Guide {auto ? 'on' : 'off'}</button>
      </div>
      <div class="top">
        <select value={mode} onChange={(e) => setMode((e.target as HTMLSelectElement).value as OutputMode)} aria-label="Output">
          <option value="auto">Auto</option><option value="color">Colour</option><option value="gray">Greyscale</option><option value="bw">B&amp;W</option>
        </select>
        <button class="link" onClick={() => importImage(true)}>Max quality</button>
      </div>
      <div class="debug">{camInfo ? `${camInfo.width}×${camInfo.height} · ${camInfo.stillCapture ? 'full-res stills' : 'video frames'} · ${overlay.ms.toFixed(0)} ms · engine ${engineVersion ?? '…'}` : ''}<br />build {__BUILD__}</div>
    </div>
  );
}

function Overlay(p: { quad: Quad | null; hint: Hint; progress: number; frameW: number; frameH: number; video: HTMLVideoElement | null; stage: HTMLDivElement | null }) {
  if (!p.quad || !p.video || !p.stage || !p.video.videoWidth) return null;
  const W = p.stage.clientWidth, H = p.stage.clientHeight;
  // The video is shown with object-fit: cover, so map frame pixels to screen pixels.
  const vw = p.video.videoWidth, vh = p.video.videoHeight;
  const s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
  const k = vw / p.frameW;
  const pts = p.quad.map((q) => `${q.x * k * s + ox},${q.y * k * s + oy}`).join(' ');
  const good = p.hint === 'hold-steady' || p.hint === 'ready';
  return (
    <svg class="overlay" viewBox={`0 0 ${W} ${H}`}>
      <polygon points={pts} fill={good ? 'rgba(74,222,128,0.18)' : 'rgba(255,255,255,0.12)'} stroke={good ? '#4ade80' : '#fff'} stroke-width="3" stroke-linejoin="round" />
    </svg>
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
      <div class="meta">{detected ? 'Drag a corner if the outline is off' : 'Page not found: drag the corners to the page'}</div>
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
        <button class="side" onClick={onBack}>Retake</button>
        <button class="primary" onClick={save}>Save</button>
      </div>
    </div>
  );
}
