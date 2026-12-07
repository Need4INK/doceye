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

/**
 * Share of points along the quad's weakest side that sit on an edge whose
 * gradient is roughly perpendicular to that side.
 */
function edgeSupport(q: Quad, gx: Float32Array, gy: Float32Array, W: number, H: number): number {
  let worst = 1;
  for (let s = 0; s < 4; s++) {
    const a = q[s], b = q[(s + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const N = 48;
    let hit = 0;
    for (let k = 1; k < N; k++) {
      const t = k / N;
      let best = 0;
      for (let o = -2; o <= 2; o++) {
        const x = Math.round(a.x + (b.x - a.x) * t + nx * o), y = Math.round(a.y + (b.y - a.y) * t + ny * o);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = y * W + x;
        best = Math.max(best, Math.abs(gx[i] * nx + gy[i] * ny));
      }
      if (best > 24) hit++;
    }
    worst = Math.min(worst, hit / (N - 1));
  }
  return worst;
}

/**
 * True when the quad's sides are mostly thin dark rules (printed frame)
 * rather than steps between two surfaces (a page edge).
 */
function isPrintedFrame(q: Quad, lum: Uint8Array, W: number, H: number): boolean {
  const at = (x: number, y: number) => lum[Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x)))];
  let ridge = 0, total = 0;
  for (let s = 0; s < 4; s++) {
    const a = q[s], b = q[(s + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    for (let k = 2; k < 30; k++) {
      const t = k / 32;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      let c = 255;
      for (let o = -3; o <= 3; o += 0.5) c = Math.min(c, at(x + nx * o, y + ny * o));
      const l = at(x - nx * 7, y - ny * 7), r = at(x + nx * 7, y + ny * 7);
      total++;
      if (Math.min(l, r) - c > 8 && Math.abs(l - r) < 0.5 * (Math.min(l, r) - c)) ridge++;
    }
  }
  return ridge / total > 0.2;
}

/**
 * True when some side has the same surface on both sides (same chroma and
 * brightness): a shading step or fold inside the page, not the page edge.
 * `s` maps working coordinates to the full image.
 */
function hasInnerSide(q: Quad, img: RGBAImage, s: number): boolean {
  const { width: W, height: H, data } = img;
  const med = (v: number[]) => { v.sort((a, b) => a - b); return v[v.length >> 1] ?? 0; };
  for (let k = 0; k < 4; k++) {
    const a = q[k], b = q[(k + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
    const side: number[][][] = [[[], [], []], [[], [], []]];
    for (let i = 0; i < 24; i++) {
      const t = 0.1 + (0.8 * i) / 23;
      const px = a.x + (b.x - a.x) * t, py = a.y + (b.y - a.y) * t;
      for (let o = 4; o < 10; o++) for (const [j, sg] of [[0, 1], [1, -1]] as const) {
        const x = Math.round((px + sg * nx * o) / s), y = Math.round((py + sg * ny * o) / s);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const d = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) side[j][c].push(data[d + c]);
      }
    }
    if (!side[1][0].length) continue;
    const ins = side[0].map(med), out = side[1].map(med);
    const si = ins[0] + ins[1] + ins[2], so = out[0] + out[1] + out[2];
    if (si <= 0 || so <= 0) continue;
    let chroma = 0;
    for (let c = 0; c < 3; c++) chroma += Math.abs(ins[c] / si - out[c] / so);
    const ratio = so / si;
    if (chroma * 100 < 3 && ratio > 0.85 && ratio < 1.18) return true;
  }
  return false;
}

/** Point-in-convex-quad test with a tolerance (pixels) outside the edges. */
function inside(q: Quad, p: Point, tol: number): boolean {
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    // Clockwise order in image coordinates: inside points have cross >= 0.
    if (cross / Math.hypot(b.x - a.x, b.y - a.y) < -tol) return false;
  }
  return true;
}

interface Line { nx: number; ny: number; rho: number; len: number }

function intersectLines(a: Line, b: Line): Point | null {
  const det = a.nx * b.ny - a.ny * b.nx;
  if (Math.abs(det) < 1e-6) return null;
  return { x: (a.rho * b.ny - a.ny * b.rho) / det, y: (a.nx * b.rho - a.rho * b.nx) / det };
}

/**
 * Line-based candidates for pages whose outline is broken (another sheet or
 * an object touching the page): long straight edges are found with a Hough
 * transform on a smoothed image (text blurs away), merged, and every
 * plausible set of four forms a candidate quad.
 */
function quadsFromLines(cv: CV, blurred: CV, minArea: number, out: { quad: Quad; score: number }[]) {
  const W = blurred.cols, H = blurred.rows;
  // Closing (max then min filter) erases dark text and thin print, so the
  // remaining long edges are object boundaries rather than text lines.
  const sm = new cv.Mat();
  const k = Math.max(5, Math.round(Math.min(W, H) / 50)) | 1;
  const ker = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(k, k));
  cv.morphologyEx(blurred, sm, cv.MORPH_CLOSE, ker);
  ker.delete();
  cv.GaussianBlur(sm, sm, new cv.Size(0, 0), 1.2);
  const edges = new cv.Mat();
  cv.Canny(sm, edges, 10, 30);
  sm.delete();
  const segs = new cv.Mat();
  const minSide = Math.min(W, H);
  cv.HoughLinesP(edges, segs, 1, Math.PI / 180, 20, minSide * 0.1, 15);
  edges.delete();
  const raw: Line[] = [];
  const sd = new Int32Array(segs.data32S);
  for (let i = 0; i + 3 < sd.length; i += 4) {
    const [x1, y1, x2, y2] = [sd[i], sd[i + 1], sd[i + 2], sd[i + 3]];
    const len = Math.hypot(x2 - x1, y2 - y1);
    let nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    let rho = nx * x1 + ny * y1;
    if (rho < 0) { nx = -nx; ny = -ny; rho = -rho; }
    raw.push({ nx, ny, rho, len });
  }
  segs.delete();
  // Merge near-identical lines.
  raw.sort((a, b) => b.len - a.len);
  const lines: Line[] = [];
  const diag = Math.hypot(W, H);
  for (const l of raw) {
    const m = lines.find((k) => Math.abs(k.nx * l.nx + k.ny * l.ny) > Math.cos((3 * Math.PI) / 180) && Math.abs(k.rho - l.rho) < 0.012 * diag);
    if (m) m.len += l.len; else lines.push({ ...l });
  }
  lines.sort((a, b) => b.len - a.len);
  const top = lines.slice(0, 20);
  const n = top.length;
  const parallel = (a: Line, b: Line) => Math.abs(a.nx * b.nx + a.ny * b.ny) > Math.cos((35 * Math.PI) / 180);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (!parallel(top[i], top[j])) continue;
    for (let k = 0; k < n; k++) for (let l = k + 1; l < n; l++) {
      if (k === i || k === j || l === i || l === j) continue;
      if (!parallel(top[k], top[l]) || parallel(top[i], top[k])) continue;
      if (k < i) continue; // each pair of pairs once
      const pts = [intersectLines(top[i], top[k]), intersectLines(top[k], top[j]), intersectLines(top[j], top[l]), intersectLines(top[l], top[i])];
      if (pts.some((p) => !p || p.x < -2 || p.y < -2 || p.x > W + 1 || p.y > H + 1)) continue;
      const q = orderQuad(pts as Point[]);
      if (!angleOk(q) || hugsBorder(q, W, H)) continue;
      const qa = quadArea(q);
      if (qa < minArea) continue;
      out.push({ quad: q, score: qa / (minArea / 0.12) });
    }
  }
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
export interface DetectOptions {
  /** Long side of the working image. 640 is enough for live preview. */
  maxSide?: number;
  /** Sub-pixel side refinement (slower; use for the final still). */
  refine?: boolean;
}

export function detectPage(cv: CV, img: RGBAImage, opts: DetectOptions = {}): Detection {
  const { maxSide = 640, refine = true } = opts;
  const { gray, scale } = toGrayMat(cv, img, maxSide);
  const W = gray.cols, H = gray.rows;
  const minArea = W * H * 0.12;
  const blurred = new cv.Mat();
  cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0);
  const candidates: { quad: Quad; score: number; support?: number }[] = [];
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));

  for (const [lo, hi] of [[8, 24], [20, 60], [40, 120], [75, 200]]) {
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
  quadsFromLines(cv, blurred, minArea, candidates);
  const blurredKeep = blurred;
  const lum = new Uint8Array(blurred.data.subarray(0, W * H));
  gray.delete();

  // Re-score by edge support: every side of a real page outline lies on an
  // edge along its whole length; quads that merge the page with neighbouring
  // objects have a side (or part of one) running over flat areas.
  if (candidates.length) {
    const gx = new cv.Mat(), gy = new cv.Mat();
    cv.Sobel(blurredKeep, gx, cv.CV_32F, 1, 0, 3);
    cv.Sobel(blurredKeep, gy, cv.CV_32F, 0, 1, 3);
    const ax = new Float32Array(gx.data32F), ay = new Float32Array(gy.data32F);
    gx.delete(); gy.delete();
    for (const c of candidates) {
      c.support = edgeSupport(c.quad, ax, ay, W, H);
      c.score *= c.support ** 2;
    }
  }
  blurredKeep.delete();

  if (candidates.length === 0) {
    const q: Quad = [
      { x: 0, y: 0 }, { x: img.width - 1, y: 0 },
      { x: img.width - 1, y: img.height - 1 }, { x: 0, y: img.height - 1 },
    ];
    return { quad: q, score: 0, detected: false };
  }
  candidates.sort((a, b) => b.score - a.score);
  let best = candidates[0];
  // A winner outlined by thin printed rules (a ruled table, a framed photo)
  // or with a side running over paper (a fold or shading step) is not the
  // page outline: a well-supported quad around it is the page.
  const enclosing = !(isPrintedFrame(best.quad, lum, W, H) || hasInnerSide(best.quad, img, scale)) ? [] : candidates.filter((c) => c !== best && (c.support ?? 0) >= 0.4 && c.score >= 0.5 * best.score && !c.quad.some((p) => p.x < 0.01 * W || p.y < 0.01 * H || p.x > 0.99 * W || p.y > 0.99 * H) && quadArea(c.quad) > 1.08 * quadArea(best.quad) && best.quad.every((p) => inside(c.quad, p, 0.01 * Math.hypot(W, H))));
  if (enclosing.length) best = enclosing.sort((a, b) => b.score - a.score)[0];
  const coarse = best.quad.map((p) => ({ x: p.x / scale, y: p.y / scale })) as Quad;
  const refined = refine ? refineQuad(cv, img, coarse) : coarse;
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
