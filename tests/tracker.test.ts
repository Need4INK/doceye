import { describe, expect, it } from 'vitest';
import { CaptureTracker, type FrameObservation } from '../src/capture/tracker';
import type { Quad } from '../src/engine/types';

const W = 480, H = 640;
const page = (dx = 0, dy = 0, s = 1): Quad => [
  { x: 60 * s + dx, y: 60 * s + dy }, { x: 420 * s + dx, y: 70 * s + dy },
  { x: 410 * s + dx, y: 580 * s + dy }, { x: 70 * s + dx, y: 570 * s + dy },
];
const frame = (t: number, quad: Quad | null, extra: Partial<FrameObservation> = {}): FrameObservation =>
  ({ quad, frameW: W, frameH: H, sharpness: 100, brightness: 160, t, ...extra });

function run(tr: CaptureTracker, frames: FrameObservation[]) {
  return frames.map((f) => tr.push(f));
}

describe('CaptureTracker', () => {
  it('captures once after the page is held steady', () => {
    const tr = new CaptureTracker();
    const outs = run(tr, Array.from({ length: 30 }, (_, i) => frame(i * 50, page())));
    expect(outs.filter((o) => o.capture).length).toBe(1);
    const first = outs.findIndex((o) => o.capture);
    expect(first * 50).toBeGreaterThanOrEqual(700);
    expect(outs.at(-1)!.hint).toBe('captured');
  });

  it('does not capture while the phone moves', () => {
    const tr = new CaptureTracker();
    const outs = run(tr, Array.from({ length: 40 }, (_, i) => frame(i * 50, page((i % 2) * 8, 0))));
    expect(outs.some((o) => o.capture)).toBe(false);
    expect(outs.at(-1)!.hint).toBe('hold-steady');
  });

  it('asks to move closer for a small page and to fit a cut-off page', () => {
    const tr = new CaptureTracker();
    expect(tr.push(frame(0, page(0, 0, 0.35))).hint).toBe('move-closer');
    expect(tr.push(frame(50, page(-70, 0))).hint).toBe('fit-page');
  });

  it('reports darkness and blur', () => {
    const tr = new CaptureTracker();
    expect(tr.push(frame(0, page(), { brightness: 20 })).hint).toBe('too-dark');
    tr.push(frame(50, page(), { sharpness: 200 }));
    const o = tr.push(frame(100, page(), { sharpness: 60 }));
    expect(o.hint).toBe('hold-steady');
    expect(o.progress).toBe(0);
  });

  it('re-arms for the next page after the page is swapped', () => {
    const tr = new CaptureTracker();
    let t = 0;
    const seq: FrameObservation[] = [];
    for (let i = 0; i < 20; i++) seq.push(frame((t += 50), page()));
    for (let i = 0; i < 10; i++) seq.push(frame((t += 50), null));
    for (let i = 0; i < 20; i++) seq.push(frame((t += 50), page(5, 5)));
    const outs = run(tr, seq);
    expect(outs.filter((o) => o.capture).length).toBe(2);
  });
});
