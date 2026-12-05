import type { CV } from './cv';
import { orderQuad, quadArea } from './geometry';
import type { Point, Quad, RGBAImage } from './types';

export interface Detection {
  quad: Quad;
  /** 0..1 confidence-like score; 0 means fallback to the full frame. */
  score: number;
  detected: boolean;
}

function toGrayMat(cv: CV, img: RGBAImage, maxSide: number): { gray: CV; scale: number } {
  const src = cv.matFromImageData(img);
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const small = new cv.Mat();
  cv.resize(src, small, new cv.Size(Math.round(img.width * scale), Math.round(img.height * scale)), 0, 0, cv.INTER_AREA);
  src.delete();
  const gray = new cv.Mat();
  cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);
  small.delete();
  return { gray, scale };
}

function angleOk(q: Quad): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
    const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
    const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
    const deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
    if (deg < 50 || deg > 130) return false;
  }
  return true;
}

/** True when the quad is just the frame itself (3+ corners on the image border). */
function hugsBorder(q: Quad, W: number, H: number): boolean {
  const m = 0.012 * Math.max(W, H);
  return q.filter((p) => p.x < m || p.y < m || p.x > W - 1 - m || p.y > H - 1 - m).length >= 3;
}

function quadsFromBinary(cv: CV, bin: CV, minArea: number, out: { quad: Quad; score: number }[]) {
  const contours = new cv.MatVector();
  const hier = new cv.Mat();
  cv.findContours(bin, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
  for (let i = 0; i < contours.size(); i++) {
    const c = contours.get(i);
    const area = cv.contourArea(c);
    if (area >= minArea) {
      const peri = cv.arcLength(c, true);
      for (const eps of [0.015, 0.025, 0.04]) {
        const approx = new cv.Mat();
        cv.approxPolyDP(c, approx, eps * peri, true);
        if (approx.rows === 4 && cv.isContourConvex(approx)) {
          const pts: Point[] = [];
          for (let k = 0; k < 4; k++) pts.push({ x: approx.data32S[k * 2], y: approx.data32S[k * 2 + 1] });
          const q = orderQuad(pts);
          if (angleOk(q) && !hugsBorder(q, bin.cols, bin.rows)) {
            const qa = quadArea(q);
            // Prefer large quads whose area matches the contour (true page outline).
            const fill = Math.min(area, qa) / Math.max(area, qa);
            out.push({ quad: q, score: (qa / (minArea / 0.12)) * fill });
          }
          approx.delete();
          break;
        }
        approx.delete();
      }
    }
    c.delete();
  }
  contours.delete();
  hier.delete();
}

/**
 * Finds the page outline. Several binarisations are tried (edges at two
 * sensitivities, and a brightness threshold for pages lighter than the desk);
 * the largest well-formed quad wins, then each side is refined at higher
 * resolution by fitting a line to the strongest edge.
 */
export function detectPage(cv: CV, img: RGBAImage): Detection {
  const { gray, scale } = toGrayMat(cv, img, 640);
  const W = gray.cols, H = gray.rows;
  const minArea = W * H * 0.12;
  const blurred = new cv.Mat();
  cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);
  const candidates: { quad: Quad; score: number }[] = [];
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));

  for (const [lo, hi] of [[20, 60], [40, 120], [75, 200]]) {
    const edges = new cv.Mat();
    cv.Canny(blurred, edges, lo, hi);
    cv.dilate(edges, edges, kernel);
    quadsFromBinary(cv, edges, minArea, candidates);
    edges.delete();
  }
  {
    const bin = new cv.Mat();
    cv.threshold(blurred, bin, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
    const k = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9));
    cv.morphologyEx(bin, bin, cv.MORPH_CLOSE, k);
    k.delete();
    quadsFromBinary(cv, bin, minArea, candidates);
    bin.delete();
  }
  kernel.delete();
  blurred.delete();
  gray.delete();

  if (candidates.length === 0) {
    const q: Quad = [
      { x: 0, y: 0 }, { x: img.width - 1, y: 0 },
      { x: img.width - 1, y: img.height - 1 }, { x: 0, y: img.height - 1 },
    ];
    return { quad: q, score: 0, detected: false };
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const coarse = best.quad.map((p) => ({ x: p.x / scale, y: p.y / scale })) as Quad;
  const refined = refineQuad(cv, img, coarse);
  return { quad: refined, score: Math.min(1, best.score), detected: true };
}

/**
 * Refines each side: samples the gradient along the side's normal at
 * ~2000 px resolution, takes the strongest edge per sample, fits a line
 * robustly, and intersects neighbouring lines to get sub-pixel corners.
 */
export function refineQuad(cv: CV, img: RGBAImage, q: Quad): Quad {
  const { gray, scale } = toGrayMat(cv, img, 2000);
  const W = gray.cols, H = gray.rows;
  const g = new Float32Array(W * H);
  {
    const blurred = new cv.Mat();
    cv.GaussianBlur(gray, blurred, new cv.Size(3, 3), 0);
    g.set(blurred.data.subarray(0, W * H));
    blurred.delete();
  }
  gray.delete();
  const at = (x: number, y: number) => {
    const xi = Math.max(0, Math.min(W - 2, Math.floor(x))), yi = Math.max(0, Math.min(H - 2, Math.floor(y)));
    const fx = x - xi, fy = y - yi, i = yi * W + xi;
    return g[i] * (1 - fx) * (1 - fy) + g[i + 1] * fx * (1 - fy) + g[i + W] * (1 - fx) * fy + g[i + W + 1] * fx * fy;
  };
  const sq = q.map((p) => ({ x: p.x * scale, y: p.y * scale }));
  const lines: { p: Point; d: Point }[] = [];
  const search = Math.max(6, Math.round(0.012 * Math.max(W, H)));
  for (let s = 0; s < 4; s++) {
    const a = sq[s], b = sq[(s + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const n = { x: -d.y, y: d.x };
    const pts: Point[] = [];
    const N = 40;
    for (let k = 3; k < N - 3; k++) {
      const t = k / N;
      const base = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      let bestV = 0, bestO = 0;
      for (let o = -search; o <= search; o += 0.5) {
        const x = base.x + n.x * o, y = base.y + n.y * o;
        if (x < 1 || y < 1 || x > W - 2 || y > H - 2) continue;
        const v = Math.abs(at(x + n.x, y + n.y) - at(x - n.x, y - n.y));
        if (v > bestV) { bestV = v; bestO = o; }
      }
      if (bestV > 8) pts.push({ x: base.x + n.x * bestO, y: base.y + n.y * bestO });
    }
    lines.push(fitLine(pts) ?? { p: a, d });
  }
  const out: Point[] = [];
  for (let i = 0; i < 4; i++) {
    const l1 = lines[(i + 3) % 4], l2 = lines[i];
    const p = intersect(l1, l2) ?? sq[i];
    // Reject refinements that moved a corner implausibly far.
    const moved = Math.hypot(p.x - sq[i].x, p.y - sq[i].y);
    const ok = moved < search * 2.5;
    out.push({ x: (ok ? p.x : sq[i].x) / scale, y: (ok ? p.y : sq[i].y) / scale });
  }
  return out as Quad;
}

function fitLine(pts: Point[]): { p: Point; d: Point } | null {
  if (pts.length < 6) return null;
  let cur = pts;
  let model: { p: Point; d: Point } | null = null;
  for (let iter = 0; iter < 3; iter++) {
    const mx = cur.reduce((s, p) => s + p.x, 0) / cur.length;
    const my = cur.reduce((s, p) => s + p.y, 0) / cur.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const p of cur) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
    const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    model = { p: { x: mx, y: my }, d: { x: Math.cos(theta), y: Math.sin(theta) } };
    const res = pts.map((p) => Math.abs((p.x - mx) * -model!.d.y + (p.y - my) * model!.d.x));
    const sorted = [...res].sort((a, b) => a - b);
    const thr = Math.max(1.5, sorted[Math.floor(sorted.length * 0.6)] * 2);
    const next = pts.filter((_, i) => res[i] <= thr);
    if (next.length < 6) break;
    cur = next;
  }
  return model;
}

function intersect(l1: { p: Point; d: Point }, l2: { p: Point; d: Point }): Point | null {
  const det = l1.d.x * l2.d.y - l1.d.y * l2.d.x;
  if (Math.abs(det) < 1e-6) return null;
  const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / det;
  return { x: l1.p.x + l1.d.x * t, y: l1.p.y + l1.d.y * t };
}
