import type { PageSize, Point, Quad } from './types';

type V3 = [number, number, number];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Orders 4 points as top-left, top-right, bottom-right, bottom-left. */
export function orderQuad(pts: Point[]): Quad {
  const c = { x: pts.reduce((s, p) => s + p.x, 0) / 4, y: pts.reduce((s, p) => s + p.y, 0) / 4 };
  const sorted = [...pts].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  // atan2 order from -PI: starts around top-left (angle ~ -135deg) going clockwise in image coords.
  let start = 0;
  let best = Infinity;
  sorted.forEach((p, i) => {
    const s = p.x + p.y;
    if (s < best) { best = s; start = i; }
  });
  const q = [0, 1, 2, 3].map((i) => sorted[(start + i) % 4]);
  return q as Quad;
}

export function quadArea(q: Quad): number {
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const p = q[i], n = q[(i + 1) % 4];
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

/**
 * Recovers the true width/height ratio of a rectangle seen in perspective
 * (Zhang & He, "Whiteboard scanning and image enhancement", 2007).
 * Focal length is estimated from the quad; when the view is nearly
 * fronto-parallel the estimate is unstable and a phone-camera prior is used.
 */
export function recoverAspect(q: Quad, imgW: number, imgH: number): { aspect: number; focal?: number } {
  const u0 = imgW / 2, v0 = imgH / 2;
  // Zhang & He naming: m1 top-left, m2 top-right, m3 bottom-left, m4 bottom-right.
  const h = (p: Point): V3 => [p.x - u0, p.y - v0, 1];
  const m1 = h(q[0]), m2 = h(q[1]), m4 = h(q[2]), m3 = h(q[3]);
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3);
  const k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
  const n2: V3 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 * m2[2] - m1[2]];
  const n3: V3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 * m3[2] - m1[2]];

  const prior = 0.75 * Math.max(imgW, imgH); // ~26 mm-equivalent phone main camera
  let f = prior;
  let focal: number | undefined;
  const denom = n2[2] * n3[2];
  if (Math.abs(denom) > 1e-9) {
    const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / denom;
    if (f2 > 0) {
      const est = Math.sqrt(f2);
      if (est > 0.35 * prior && est < 3 * prior) { f = est; focal = est; }
    }
  }
  const norm = (n: V3) => (n[0] * n[0] + n[1] * n[1]) / (f * f) + n[2] * n[2];
  const aspect = Math.sqrt(norm(n2) / norm(n3));
  if (!Number.isFinite(aspect) || aspect <= 0) {
    const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
    const hh = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
    return { aspect: w / hh };
  }
  return { aspect, focal };
}

const STANDARDS: { name: string; w: number; h: number }[] = [
  { name: 'A4', w: 210, h: 297 },
  { name: 'Letter', w: 215.9, h: 279.4 },
  { name: 'A5', w: 148, h: 210 },
  { name: 'Legal', w: 215.9, h: 355.6 },
];

/**
 * Chooses the output page size. Aspect within `tol` of a standard size snaps
 * to it at 300 DPI; otherwise the measured proportions are kept and the pixel
 * size follows from the source resolution (no upscaling beyond 1.25x).
 */
export function choosePageSize(aspect: number, q: Quad, tol = 0.03): { width: number; height: number; page: PageSize } {
  const portrait = aspect <= 1;
  const a = portrait ? aspect : 1 / aspect; // short/long
  const srcLong = Math.max(
    (dist(q[0], q[1]) + dist(q[3], q[2])) / 2,
    (dist(q[0], q[3]) + dist(q[1], q[2])) / 2,
  );
  for (const s of STANDARDS) {
    if (Math.abs(a - s.w / s.h) / (s.w / s.h) <= tol) {
      // Physical size known: render at 300 DPI unless the capture is far too small.
      let dpi = 300;
      const needLong = (s.h / 25.4) * dpi;
      if (srcLong * 1.25 < needLong) dpi = Math.max(150, Math.floor((srcLong * 1.25 * 25.4) / s.h));
      const longPx = Math.round((s.h / 25.4) * dpi);
      const shortPx = Math.round((s.w / 25.4) * dpi);
      const page: PageSize = portrait
        ? { widthMm: s.w, heightMm: s.h, standard: s.name, dpi }
        : { widthMm: s.h, heightMm: s.w, standard: s.name, dpi };
      return portrait ? { width: shortPx, height: longPx, page } : { width: longPx, height: shortPx, page };
    }
  }
  // Unknown size (receipt, card...): keep proportions; assume the long side spans the capture.
  const longPx = Math.round(Math.min(srcLong * 1.25, 4200));
  const shortPx = Math.round(longPx * a);
  const width = portrait ? shortPx : longPx;
  const height = portrait ? longPx : shortPx;
  // Without a physical reference, assume 300 DPI for the PDF.
  const dpi = 300;
  return { width, height, page: { widthMm: (width / dpi) * 25.4, heightMm: (height / dpi) * 25.4, dpi } };
}
