// Synthetic phone captures: a reference page placed in 3D in front of a pinhole
// camera (iPhone 12 main camera geometry), lit unevenly, blurred, noised and
// JPEG-compressed. True corners are known exactly.
import type { CV } from '../src/engine/cv';
import type { Point, Quad, RGBAImage } from '../src/engine/types';
import { createCanvas } from '@napi-rs/canvas';
import { rng } from './pages';

/** Draws desk clutter or an occluder into an RGBA layer the size of the frame. */
function layer(W: number, H: number, draw: (g: ReturnType<ReturnType<typeof createCanvas>['getContext']>) => void): Uint8ClampedArray {
  const c = createCanvas(W, H);
  const g = c.getContext('2d');
  draw(g);
  const d = g.getImageData(0, 0, W, H).data;
  return new Uint8ClampedArray(d.buffer, d.byteOffset, d.length);
}

export interface Condition {
  name: string;
  pitch: number; yaw: number; roll: number; // degrees
  fill: number; // page height as a share of frame height
  desk: [number, number, number];
  deskTexture: number;
  exposure: number;
  /** Linear light falloff: brightness at the far side relative to the near side. */
  falloff: number;
  vignette: number;
  shadow: null | { factor: number; soft: number };
  /** Other objects on the desk, including a second sheet of paper partly under the page. */
  clutter?: boolean;
  /** A thumb holding the page, covering part of one edge. */
  occluder?: boolean;
  cast: [number, number, number];
  blur: number;
  noise: number;
}

export const CONDITIONS: Condition[] = [
  { name: 'ideal', pitch: 8, yaw: 3, roll: 2, fill: 0.86, desk: [95, 70, 50], deskTexture: 18, exposure: 0.95, falloff: 0.9, vignette: 0.12, shadow: null, cast: [1, 1, 0.96], blur: 0.7, noise: 2 },
  { name: 'angle', pitch: 32, yaw: 14, roll: -7, fill: 0.8, desk: [120, 120, 125], deskTexture: 10, exposure: 0.92, falloff: 0.85, vignette: 0.15, shadow: null, cast: [1, 1, 0.97], blur: 0.8, noise: 2.5 },
  { name: 'uneven', pitch: 12, yaw: -6, roll: 4, fill: 0.85, desk: [70, 55, 45], deskTexture: 15, exposure: 1.0, falloff: 0.45, vignette: 0.3, shadow: null, cast: [1.08, 1.0, 0.8], blur: 0.8, noise: 3 },
  { name: 'shadow', pitch: 10, yaw: 4, roll: -3, fill: 0.85, desk: [95, 70, 50], deskTexture: 18, exposure: 0.95, falloff: 0.85, vignette: 0.15, shadow: { factor: 0.5, soft: 14 }, cast: [1, 1, 0.95], blur: 0.8, noise: 2.5 },
  { name: 'lowcontrast', pitch: 10, yaw: -4, roll: 3, fill: 0.8, desk: [222, 220, 214], deskTexture: 6, exposure: 0.95, falloff: 0.85, vignette: 0.12, shadow: null, cast: [1, 1, 0.97], blur: 0.8, noise: 2.5 },
  { name: 'clutter', pitch: 12, yaw: 6, roll: 9, fill: 0.72, desk: [110, 85, 60], deskTexture: 18, exposure: 0.95, falloff: 0.85, vignette: 0.15, shadow: null, cast: [1, 1, 0.95], blur: 0.8, noise: 2.5, clutter: true },
  { name: 'occluded', pitch: 15, yaw: -5, roll: -4, fill: 0.84, desk: [60, 60, 65], deskTexture: 10, exposure: 0.95, falloff: 0.85, vignette: 0.15, shadow: null, cast: [1, 1, 0.95], blur: 0.8, noise: 2.5, occluder: true },
  { name: 'dim', pitch: 14, yaw: 5, roll: -2, fill: 0.84, desk: [80, 80, 85], deskTexture: 12, exposure: 0.5, falloff: 0.8, vignette: 0.25, shadow: null, cast: [0.92, 1.0, 1.1], blur: 1.3, noise: 6 },
];

export const CAMERA = { width: 3024, height: 4032, focal: 0.72 * 4032 };

function rotation(pitch: number, yaw: number, roll: number) {
  const [a, b, c] = [pitch, yaw, roll].map((d) => (d * Math.PI) / 180);
  const Rx = [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
  const Ry = [[Math.cos(b), 0, Math.sin(b)], [0, 1, 0], [-Math.sin(b), 0, Math.cos(b)]];
  const Rz = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]];
  const mul = (A: number[][], B: number[][]) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  return mul(Rz, mul(Ry, Rx));
}

export function projectCorners(wMm: number, hMm: number, c: Condition): Quad {
  const R = rotation(c.pitch, c.yaw, c.roll);
  const { width: W, height: H, focal: f } = CAMERA;
  let Z = (f * hMm) / (c.fill * H);
  for (let attempt = 0; attempt < 30; attempt++) {
    const pts = [[-wMm / 2, -hMm / 2], [wMm / 2, -hMm / 2], [wMm / 2, hMm / 2], [-wMm / 2, hMm / 2]].map(([x, y]) => {
      const X = R[0][0] * x + R[0][1] * y, Y = R[1][0] * x + R[1][1] * y, Zc = R[2][0] * x + R[2][1] * y + Z;
      return { x: (f * X) / Zc + W / 2, y: (f * Y) / Zc + H / 2 };
    });
    const m = 0.03 * W;
    if (pts.every((p) => p.x > m && p.y > m && p.x < W - m && p.y < H - m)) return pts as Quad;
    Z *= 1.05;
  }
  throw new Error('page does not fit in frame');
}

function gaussNoise(r: () => number) {
  let spare: number | null = null;
  return () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let u = 0, v = 0;
    while (u === 0) u = r();
    v = r();
    const m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(2 * Math.PI * v);
    return m * Math.cos(2 * Math.PI * v);
  };
}

/** Low-frequency random field in 0..1 at full size. */
function smoothField(cv: CV, r: () => number, W: number, H: number, cells: number): Float32Array {
  const gw = cells, gh = Math.round((cells * H) / W);
  const small = new cv.Mat(gh, gw, cv.CV_32FC1);
  for (let i = 0; i < gw * gh; i++) small.data32F[i] = r();
  const big = new cv.Mat();
  cv.resize(small, big, new cv.Size(W, H), 0, 0, cv.INTER_CUBIC);
  const out = new Float32Array(big.data32F);
  small.delete(); big.delete();
  return out;
}

export function makeCapture(cv: CV, page: RGBAImage, wMm: number, hMm: number, c: Condition, seed: number): { image: RGBAImage; quad: Quad } {
  const r = rng(seed);
  const gauss = gaussNoise(r);
  const { width: W, height: H } = CAMERA;
  const quad = projectCorners(wMm, hMm, c);

  // Warp page and its alpha into the frame.
  const src = cv.matFromImageData(page);
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, page.width, 0, page.width, page.height, 0, page.height]);
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, quad.flatMap((p: Point) => [p.x, p.y]));
  const M = cv.getPerspectiveTransform(from, to);
  const warped = new cv.Mat();
  cv.warpPerspective(src, warped, M, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(0, 0, 0, 0));
  [src, from, to, M].forEach((m) => m.delete());
  // Copy out of the WASM heap: later allocations can grow it and detach views.
  const pw = new Uint8Array(warped.data);

  const tex = smoothField(cv, r, W, H, 40);
  const tex2 = smoothField(cv, r, W, H, 300);
  const n = W * H;
  const rgb = new Float32Array(n * 3);
  const paper = [250 / 255, 247 / 255, 240 / 255];
  const cx0 = (quad[0].x + quad[2].x) / 2, cy0 = (quad[0].y + quad[2].y) / 2;
  const clutter = c.clutter ? layer(W, H, (g) => {
    // A second sheet sticking out from under the page, a dark phone, a pen, a mug.
    g.save(); g.translate(cx0 + 0.18 * W, cy0 - 0.12 * H); g.rotate(0.35);
    g.fillStyle = 'rgb(236,234,228)'; g.fillRect(-0.3 * W, -0.25 * H, 0.6 * W, 0.5 * H);
    g.fillStyle = 'rgb(40,40,40)';
    for (let k = 0; k < 9; k++) g.fillRect(-0.25 * W, -0.2 * H + k * 0.03 * H, 0.4 * W, 0.006 * H);
    g.restore();
    g.fillStyle = 'rgb(25,25,30)'; g.beginPath(); g.roundRect(0.02 * W, 0.78 * H, 0.22 * W, 0.2 * H, 0.03 * W); g.fill();
    g.strokeStyle = 'rgb(30,60,160)'; g.lineWidth = 0.012 * W; g.beginPath(); g.moveTo(0.7 * W, 0.92 * H); g.lineTo(0.97 * W, 0.8 * H); g.stroke();
    g.fillStyle = 'rgb(180,50,40)'; g.beginPath(); g.arc(0.9 * W, 0.08 * H, 0.08 * W, 0, Math.PI * 2); g.fill();
  }) : null;
  for (let i = 0; i < n; i++) {
    const a = pw[i * 4 + 3] / 255;
    for (let ch = 0; ch < 3; ch++) {
      let desk = c.desk[ch] + (tex[i] - 0.5) * 2 * c.deskTexture + (tex2[i] - 0.5) * c.deskTexture;
      if (clutter) { const ca = clutter[i * 4 + 3] / 255; desk = desk * (1 - ca) + clutter[i * 4 + ch] * ca; }
      rgb[i * 3 + ch] = desk * (1 - a) + pw[i * 4 + ch] * paper[ch] * a;
    }
  }
  if (c.occluder) {
    // Thumb over the middle of the bottom edge.
    const bx = (quad[2].x + quad[3].x) / 2, by = (quad[2].y + quad[3].y) / 2;
    const occ = layer(W, H, (g) => {
      g.fillStyle = 'rgb(214,160,130)';
      g.beginPath(); g.ellipse(bx, by + 0.03 * H, 0.05 * W, 0.07 * H, 0.2, 0, Math.PI * 2); g.fill();
      g.fillRect(bx - 0.05 * W, by + 0.03 * H, 0.1 * W, H);
    });
    for (let i = 0; i < n; i++) {
      const oa = occ[i * 4 + 3] / 255;
      if (oa > 0) for (let ch = 0; ch < 3; ch++) rgb[i * 3 + ch] = rgb[i * 3 + ch] * (1 - oa) + occ[i * 4 + ch] * oa;
    }
  }
  warped.delete();

  // Illumination: directional falloff, vignette, optional hard shadow, colour cast.
  const ang = r() * Math.PI * 2;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const shadowMask = new Float32Array(n);
  if (c.shadow) {
    // A straight-edged shadow (phone or hand) covering a corner region of the page.
    const sm = new cv.Mat(H, W, cv.CV_32FC1, new cv.Scalar(0));
    const cx = (quad[0].x + quad[2].x) / 2, cy = (quad[0].y + quad[2].y) / 2;
    const pts = cv.matFromArray(4, 1, cv.CV_32SC2, [
      0, 0, Math.round(cx + 0.15 * W), 0, Math.round(cx - 0.1 * W), Math.round(cy + 0.05 * H), 0, Math.round(cy + 0.15 * H),
    ]);
    const vec = new cv.MatVector();
    vec.push_back(pts);
    cv.fillPoly(sm, vec, new cv.Scalar(1));
    cv.GaussianBlur(sm, sm, new cv.Size(0, 0), c.shadow.soft);
    shadowMask.set(sm.data32F);
    sm.delete(); pts.delete(); vec.delete();
  }
  const out = new Uint8ClampedArray(n * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const u = (x / W - 0.5) * dx + (y / H - 0.5) * dy; // -0.7..0.7
      let L = c.exposure * (1 - (1 - c.falloff) * (u + 0.7) / 1.4);
      const rr = Math.hypot(x / W - 0.5, y / H - 0.5) / 0.707;
      L *= 1 - c.vignette * rr * rr;
      if (c.shadow) L *= 1 - (1 - c.shadow.factor) * shadowMask[i];
      for (let ch = 0; ch < 3; ch++) rgb[i * 3 + ch] *= L * c.cast[ch];
    }
  }
  // Optics blur.
  const bm = cv.matFromArray(H, W, cv.CV_32FC3, rgb);
  cv.GaussianBlur(bm, bm, new cv.Size(0, 0), c.blur);
  const blurred = bm.data32F as Float32Array;
  for (let i = 0; i < n; i++) {
    const lumNoise = gauss() * c.noise;
    for (let ch = 0; ch < 3; ch++) {
      const v = blurred[i * 3 + ch];
      out[i * 4 + ch] = v + lumNoise + gauss() * c.noise * 0.6 * Math.sqrt(Math.max(v, 1) / 128);
    }
    out[i * 4 + 3] = 255;
  }
  bm.delete();
  return { image: { width: W, height: H, data: out }, quad };
}
