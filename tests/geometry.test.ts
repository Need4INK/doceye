import { describe, expect, it } from 'vitest';
import { choosePageSize, orderQuad, recoverAspect } from '../src/engine/geometry';
import { CAMERA, CONDITIONS, projectCorners } from '../harness/synth';

describe('orderQuad', () => {
  it('orders shuffled corners TL, TR, BR, BL', () => {
    const q = orderQuad([{ x: 90, y: 110 }, { x: 10, y: 5 }, { x: 5, y: 100 }, { x: 100, y: 0 }]);
    expect(q).toEqual([{ x: 10, y: 5 }, { x: 100, y: 0 }, { x: 90, y: 110 }, { x: 5, y: 100 }]);
  });
});

describe('recoverAspect', () => {
  for (const c of CONDITIONS) {
    it(`recovers A4 proportions under "${c.name}" (pitch ${c.pitch}°, yaw ${c.yaw}°)`, () => {
      const q = projectCorners(210, 297, c);
      const { aspect } = recoverAspect(q, CAMERA.width, CAMERA.height);
      expect(Math.abs(aspect - 210 / 297) / (210 / 297)).toBeLessThan(0.01);
    });
  }
  it('beats naive edge averaging at a steep angle', () => {
    const q = projectCorners(210, 297, CONDITIONS.find((c) => c.name === 'angle')!);
    const d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    const naive = (d(q[0], q[1]) + d(q[3], q[2])) / (d(q[0], q[3]) + d(q[1], q[2]));
    const { aspect } = recoverAspect(q, CAMERA.width, CAMERA.height);
    expect(Math.abs(aspect - 210 / 297)).toBeLessThan(Math.abs(naive - 210 / 297));
  });
});

describe('choosePageSize', () => {
  const q = projectCorners(210, 297, CONDITIONS[0]);
  it('snaps near-A4 to A4 at 300 DPI', () => {
    const s = choosePageSize(0.71, q);
    expect(s.page.standard).toBe('A4');
    expect([s.width, s.height]).toEqual([2480, 3508]);
  });
  it('keeps receipt proportions', () => {
    const s = choosePageSize(0.4, q);
    expect(s.page.standard).toBeUndefined();
    expect(s.width / s.height).toBeCloseTo(0.4, 2);
  });
});
