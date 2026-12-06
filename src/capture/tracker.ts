// Decides when a live frame is good enough to capture. Pure logic, no DOM,
// so it is unit-tested with synthetic frame sequences.
import type { Point, Quad } from '../engine/types';

export interface FrameObservation {
  /** Detected page in frame pixels, or null. */
  quad: Quad | null;
  frameW: number;
  frameH: number;
  /** Variance of the Laplacian inside the page (higher = sharper). */
  sharpness: number;
  /** Mean luminance inside the page, 0..255. */
  brightness: number;
  /** Timestamp in ms. */
  t: number;
}

export type Hint = 'searching' | 'move-closer' | 'fit-page' | 'too-dark' | 'hold-steady' | 'ready' | 'captured';

export interface TrackerOutput {
  hint: Hint;
  /** Smoothed quad for drawing the overlay. */
  quad: Quad | null;
  /** 0..1 progress towards an automatic capture. */
  progress: number;
  /** True exactly once when an automatic capture should fire. */
  capture: boolean;
}

export interface TrackerOptions {
  /** How long the page must stay steady before auto-capture, ms. */
  holdMs: number;
  /** Max mean corner motion between frames, as a share of the frame diagonal. */
  maxMotion: number;
  /** Minimum page area as a share of the frame. */
  minArea: number;
  minBrightness: number;
  /** Frame sharpness must reach this share of the recent best. */
  minRelSharpness: number;
}

export const DEFAULT_TRACKER: TrackerOptions = {
  holdMs: 700,
  maxMotion: 0.006,
  minArea: 0.2,
  minBrightness: 45,
  minRelSharpness: 0.7,
};

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

function area(q: Quad): number {
  let a = 0;
  for (let i = 0; i < 4; i++) a += q[i].x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * q[i].y;
  return Math.abs(a) / 2;
}

export class CaptureTracker {
  private smooth: Quad | null = null;
  private last: Quad | null = null;
  private steadySince = -1;
  private lostSince = -1;
  private armed = true;
  private captureQuad: Quad | null = null;
  private sharpHist: number[] = [];

  constructor(private o: TrackerOptions = DEFAULT_TRACKER) {}

  /** Call after a manual capture too, so the same page is not captured twice. */
  markCaptured(q: Quad | null) {
    this.armed = false;
    this.captureQuad = q ?? this.smooth;
    this.steadySince = -1;
  }

  reset() {
    this.smooth = this.last = this.captureQuad = null;
    this.steadySince = this.lostSince = -1;
    this.armed = true;
    this.sharpHist = [];
  }

  push(f: FrameObservation): TrackerOutput {
    const diag = Math.hypot(f.frameW, f.frameH);
    if (!f.quad) {
      if (this.lostSince < 0) this.lostSince = f.t;
      // Page gone for a while: re-arm for the next page.
      if (f.t - this.lostSince > 400) { this.armed = true; this.captureQuad = null; this.smooth = null; }
      this.last = null;
      this.steadySince = -1;
      return { hint: 'searching', quad: this.smooth, progress: 0, capture: false };
    }
    this.lostSince = -1;
    const q = f.quad;
    const motion = this.last ? q.reduce((s, p, i) => s + dist(p, this.last![i]), 0) / 4 / diag : 1;
    this.last = q;
    this.smooth = this.smooth && motion < 0.03
      ? (this.smooth.map((p, i) => ({ x: p.x * 0.5 + q[i].x * 0.5, y: p.y * 0.5 + q[i].y * 0.5 })) as Quad)
      : q;

    // A new page (or a big move) after a capture re-arms auto-capture.
    if (!this.armed && this.captureQuad) {
      const moved = q.reduce((s, p, i) => s + dist(p, this.captureQuad![i]), 0) / 4 / diag;
      if (moved > 0.08) { this.armed = true; this.captureQuad = null; }
    }

    this.sharpHist.push(f.sharpness);
    if (this.sharpHist.length > 30) this.sharpHist.shift();
    const best = Math.max(...this.sharpHist);

    const out = (hint: Hint, progress = 0, capture = false): TrackerOutput => ({ hint, quad: this.smooth, progress, capture });
    if (area(q) / (f.frameW * f.frameH) < this.o.minArea) { this.steadySince = -1; return out('move-closer'); }
    const m = 0.01 * Math.max(f.frameW, f.frameH);
    if (q.some((p) => p.x < m || p.y < m || p.x > f.frameW - m || p.y > f.frameH - m)) { this.steadySince = -1; return out('fit-page'); }
    if (f.brightness < this.o.minBrightness) { this.steadySince = -1; return out('too-dark'); }
    if (!this.armed) return out('captured');
    if (motion > this.o.maxMotion || f.sharpness < this.o.minRelSharpness * best) {
      this.steadySince = -1;
      return out('hold-steady');
    }
    if (this.steadySince < 0) this.steadySince = f.t;
    const progress = Math.min(1, (f.t - this.steadySince) / this.o.holdMs);
    if (progress >= 1) {
      this.markCaptured(q);
      return out('ready', 1, true);
    }
    return out('hold-steady', progress);
  }
}
