// Camera access with the best still quality each platform allows.
//  - Chrome/Android: ImageCapture.takePhoto() returns a full-sensor still.
//  - Safari/iOS: no ImageCapture, so we grab a short burst of full-resolution
//    video frames and keep the sharpest. The native camera (file input) remains
//    available for maximum quality.

export interface CameraInfo {
  width: number;
  height: number;
  label: string;
  stillCapture: boolean;
  torch: boolean;
}

export class Camera {
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private imageCapture: any = null;
  private preview: OffscreenCanvas | HTMLCanvasElement | null = null;
  info: CameraInfo | null = null;

  constructor(readonly video: HTMLVideoElement) {}

  async start(): Promise<CameraInfo> {
    this.stop();
    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        // Ask high; browsers pick the closest mode the camera offers.
        width: { ideal: 4032 },
        height: { ideal: 3024 },
        aspectRatio: { ideal: 4 / 3 },
      },
    };
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.track = this.stream.getVideoTracks()[0];
    this.video.srcObject = this.stream;
    this.video.setAttribute('playsinline', '');
    this.video.muted = true;
    await this.video.play();
    await new Promise<void>((r) => (this.video.videoWidth ? r() : (this.video.onloadedmetadata = () => r())));
    const caps: any = this.track.getCapabilities?.() ?? {};
    const IC = (globalThis as any).ImageCapture;
    if (IC) {
      try { this.imageCapture = new IC(this.track); } catch { this.imageCapture = null; }
    }
    // Continuous autofocus where supported (Android).
    if (caps.focusMode?.includes?.('continuous')) {
      this.track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] }).catch(() => {});
    }
    this.info = {
      width: this.video.videoWidth,
      height: this.video.videoHeight,
      label: this.track.label,
      stillCapture: !!this.imageCapture,
      torch: !!caps.torch,
    };
    return this.info;
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = this.track = this.imageCapture = null;
  }

  async setTorch(on: boolean) {
    await this.track?.applyConstraints({ advanced: [{ torch: on } as any] }).catch(() => {});
  }

  /** Current frame scaled so its long side is `maxSide`, for live detection. */
  grabPreview(maxSide = 640): ImageData | null {
    const v = this.video;
    if (!v.videoWidth) return null;
    const s = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.round(v.videoWidth * s), h = Math.round(v.videoHeight * s);
    if (!this.preview || this.preview.width !== w || this.preview.height !== h) {
      this.preview = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    }
    const g = this.preview.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    g.drawImage(v, 0, 0, w, h);
    return g.getImageData(0, 0, w, h);
  }

  /** Best available still. `source` says which path produced it. */
  async capture(): Promise<{ bitmap: ImageBitmap; source: 'photo' | 'burst' }> {
    if (this.imageCapture) {
      try {
        const pc = await this.imageCapture.getPhotoCapabilities().catch(() => null);
        const settings = pc?.imageWidth?.max ? { imageWidth: pc.imageWidth.max } : undefined;
        const blob: Blob = await this.imageCapture.takePhoto(settings);
        const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
        return { bitmap, source: 'photo' };
      } catch {
        // Fall through to the burst path (some devices reject takePhoto).
      }
    }
    return { bitmap: await this.burst(5), source: 'burst' };
  }

  /** Grabs n full-resolution frames ~60 ms apart and returns the sharpest. */
  private async burst(n: number): Promise<ImageBitmap> {
    const frames: { bm: ImageBitmap; score: number }[] = [];
    for (let i = 0; i < n; i++) {
      const bm = await createImageBitmap(this.video);
      frames.push({ bm, score: sharpnessOf(bm) });
      await new Promise((r) => setTimeout(r, 60));
    }
    frames.sort((a, b) => b.score - a.score);
    frames.slice(1).forEach((f) => f.bm.close());
    return frames[0].bm;
  }
}

/** Cheap sharpness score: mean squared horizontal+vertical gradient of a central crop. */
function sharpnessOf(bm: ImageBitmap): number {
  const S = 256;
  const c = new OffscreenCanvas(S, S);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const cw = bm.width / 2, ch = bm.height / 2;
  g.drawImage(bm, bm.width / 4, bm.height / 4, cw, ch, 0, 0, S, S);
  const d = g.getImageData(0, 0, S, S).data;
  let s = 0;
  for (let y = 1; y < S; y++) for (let x = 1; x < S; x++) {
    const i = (y * S + x) * 4;
    const v = d[i + 1], dx = v - d[i - 4 + 1], dy = v - d[i - S * 4 + 1];
    s += dx * dx + dy * dy;
  }
  return s;
}

/** Opens the platform camera app / photo picker and returns the chosen image. */
export function pickImage(useCamera: boolean): Promise<ImageBitmap | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (useCamera) input.setAttribute('capture', 'environment');
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      try { resolve(await createImageBitmap(f, { imageOrientation: 'from-image' } as ImageBitmapOptions)); } catch { resolve(null); }
    };
    input.click();
  });
}
