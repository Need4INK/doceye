import { useEffect, useRef, useState } from 'preact/hooks';
import { CaptureTracker, type Hint } from '../../src/capture/tracker';
import type { OutputMode, Quad } from '../../src/engine/types';
import { Camera, pickImage, type CameraInfo } from './camera';
import { EngineClient, type ProcessResult } from './engineClient';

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

type Screen = { kind: 'camera' } | { kind: 'processing' } | { kind: 'result'; result: ProcessResult; source: string; totalMs: number };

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
  const [auto, setAuto] = useState(() => localStorage.getItem('doceye.auto') !== 'off');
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
      if (!busyRef.current) {
        const frame = cam.grabPreview(640);
        if (frame) {
          const fw = frame.width, fh = frame.height;
          try {
            const r = await engine.detect(frame);
            if (!alive) return;
            const out = trackerRef.current.push({ quad: r.quad, frameW: fw, frameH: fh, sharpness: r.sharpness, brightness: r.brightness, t: performance.now() });
            setOverlay({ quad: out.quad, hint: out.hint, progress: out.progress, frameW: fw, frameH: fh, ms: r.ms });
            if (out.capture && autoRef.current) await doCapture();
          } catch { /* engine still loading */ }
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return () => { alive = false; cam.stop(); };
  }, [screen.kind]);

  async function finish(bitmap: ImageBitmap, source: string, t0: number) {
    setScreen({ kind: 'processing' });
    try {
      const result = await engine.process(bitmap, mode);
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

  if (screen.kind === 'processing') return <div class="center"><div class="spinner" /><p>Processing…</p></div>;
  if (screen.kind === 'result') return <Result {...screen} onBack={() => setScreen({ kind: 'camera' })} />;

  return (
    <div class="camera" ref={stageRef}>
      <video ref={videoRef} playsInline muted autoPlay />
      <Overlay {...overlay} video={videoRef.current} stage={stageRef.current} />
      <div class="hint">{camError ?? (engineVersion ? HINTS[overlay.hint] : 'Loading scanner…')}</div>
      <div class="bottom">
        <button class="side" onClick={() => importImage(false)} aria-label="Import a photo">Import</button>
        <button class="shutter" onClick={doCapture} aria-label="Capture" disabled={!camInfo}>
          <svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="none" stroke="white" stroke-width="5" /><circle cx="40" cy="40" r="27" fill="white" /><circle cx="40" cy="40" r="34" fill="none" stroke="#4ade80" stroke-width="5" stroke-dasharray={`${overlay.progress * 213.6} 213.6`} transform="rotate(-90 40 40)" /></svg>
        </button>
        <button class={`side ${auto ? 'on' : ''}`} onClick={() => { setAuto(!auto); localStorage.setItem('doceye.auto', auto ? 'off' : 'on'); }}>Auto {auto ? 'on' : 'off'}</button>
      </div>
      <div class="top">
        <select value={mode} onChange={(e) => setMode((e.target as HTMLSelectElement).value as OutputMode)} aria-label="Output">
          <option value="auto">Auto</option><option value="color">Colour</option><option value="gray">Greyscale</option><option value="bw">B&amp;W</option>
        </select>
        <button class="link" onClick={() => importImage(true)}>Max quality</button>
      </div>
      <div class="debug">{camInfo ? `${camInfo.width}×${camInfo.height} · ${camInfo.stillCapture ? 'full-res stills' : 'video frames'} · ${overlay.ms.toFixed(0)} ms · engine ${engineVersion ?? '…'}` : ''}</div>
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
