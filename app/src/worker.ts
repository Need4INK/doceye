/// <reference lib="webworker" />
// All pixel work happens here so the camera preview stays smooth.
import { loadCV } from '../../src/engine/cv';
import { detectPage } from '../../src/engine/detect';
import { frameStats } from '../../src/engine/quality';
import { processPage, ENGINE_VERSION } from '../../src/engine/pipeline';
import type { OutputMode, Quad, RGBAImage } from '../../src/engine/types';

export type WorkerRequest =
  | { id: number; type: 'init' }
  | { id: number; type: 'detect'; frame: ImageData }
  | { id: number; type: 'detectStill'; image: ImageBitmap }
  | { id: number; type: 'process'; image: ImageBitmap | ImageData; mode: OutputMode; quad?: Quad };

const cvReady = loadCV();

function toImageData(src: ImageBitmap | ImageData): RGBAImage {
  if (!(src instanceof ImageBitmap)) return src;
  const c = new OffscreenCanvas(src.width, src.height);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0);
  src.close();
  return g.getImageData(0, 0, c.width, c.height);
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  try {
    const cv = await cvReady;
    if (msg.type === 'init') {
      self.postMessage({ id: msg.id, ok: true, version: ENGINE_VERSION });
    } else if (msg.type === 'detect') {
      const t = performance.now();
      const d = detectPage(cv, msg.frame, { maxSide: 640, refine: false });
      const stats = frameStats(cv, msg.frame, d.detected ? d.quad : null);
      self.postMessage({ id: msg.id, ok: true, quad: d.detected ? d.quad : null, ...stats, ms: performance.now() - t });
    } else if (msg.type === 'detectStill') {
      const img = toImageData(msg.image);
      const d = detectPage(cv, img);
      self.postMessage({ id: msg.id, ok: true, quad: d.detected ? d.quad : null });
    } else if (msg.type === 'process') {
      const img = toImageData(msg.image);
      const t = performance.now();
      const res = processPage(cv, img, { engineVersion: ENGINE_VERSION, mode: msg.mode, rotation: 0, quad: msg.quad });
      const out = new ImageData(new Uint8ClampedArray(res.image.data), res.image.width, res.image.height);
      self.postMessage(
        { id: msg.id, ok: true, image: out, mode: res.mode, page: res.page, quad: res.quad, detected: res.info.detected, ms: performance.now() - t, source: { width: img.width, height: img.height } },
        [out.data.buffer],
      );
    }
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String(err instanceof Error ? err.message : err) });
  }
};
