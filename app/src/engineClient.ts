// Promise wrapper around the engine worker.
import type { OutputMode, PageSize, Quad } from '../../src/engine/types';

export interface DetectResult { quad: Quad | null; sharpness: number; brightness: number; ms: number }
export interface ProcessResult { image: ImageData; mode: string; page: PageSize; quad: Quad; detected: boolean; ms: number; source: { width: number; height: number } }

export class EngineClient {
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private next = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  readonly ready: Promise<string>;

  constructor() {
    this.worker.onmessage = (e) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data); else p.reject(new Error(e.data.error));
    };
    this.ready = this.call({ type: 'init' }).then((r) => r.version);
  }

  private call(msg: object, transfer: Transferable[] = []): Promise<any> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }

  detect(frame: ImageData): Promise<DetectResult> {
    return this.call({ type: 'detect', frame }, [frame.data.buffer]);
  }

  /** Page outline on a full-resolution still (the bitmap is consumed). */
  async detectStill(image: ImageBitmap): Promise<Quad | null> {
    return (await this.call({ type: 'detectStill', image }, [image])).quad;
  }

  process(image: ImageBitmap, mode: OutputMode = 'auto', quad?: Quad): Promise<ProcessResult> {
    return this.call({ type: 'process', image, mode, quad }, [image]);
  }
}
