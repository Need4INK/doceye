import type { CV } from '../src/engine/cv';
import type { Quad, RGBAImage } from '../src/engine/types';

export function gray(img: RGBAImage): Float32Array {
  const n = img.width * img.height;
  const g = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = 0.299 * img.data[j] + 0.587 * img.data[j + 1] + 0.114 * img.data[j + 2];
  return g;
}

function blurF(cv: CV, a: Float32Array, W: number, H: number, sigma: number): Float32Array {
  const m = cv.matFromArray(H, W, cv.CV_32FC1, a);
  const o = new cv.Mat();
  cv.GaussianBlur(m, o, new cv.Size(0, 0), sigma, sigma, cv.BORDER_REPLICATE);
  const r = new Float32Array(o.data32F);
  m.delete(); o.delete();
  return r;
}

/** Mean SSIM on luminance (Wang et al. 2004, Gaussian window sigma 1.5). */
export function ssim(cv: CV, a: Float32Array, b: Float32Array, W: number, H: number): number {
  const n = W * H;
  const aa = new Float32Array(n), bb = new Float32Array(n), ab = new Float32Array(n);
  for (let i = 0; i < n; i++) { aa[i] = a[i] * a[i]; bb[i] = b[i] * b[i]; ab[i] = a[i] * b[i]; }
  const ma = blurF(cv, a, W, H, 1.5), mb = blurF(cv, b, W, H, 1.5);
  const saa = blurF(cv, aa, W, H, 1.5), sbb = blurF(cv, bb, W, H, 1.5), sab = blurF(cv, ab, W, H, 1.5);
  const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const va = saa[i] - ma[i] * ma[i], vb = sbb[i] - mb[i] * mb[i], cov = sab[i] - ma[i] * mb[i];
    s += ((2 * ma[i] * mb[i] + C1) * (2 * cov + C2)) / ((ma[i] ** 2 + mb[i] ** 2 + C1) * (va + vb + C2));
  }
  return s / n;
}

export function normText(s: string): string {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

/** Character error rate: Levenshtein distance / reference length. */
export function cer(ref: string, hyp: string): number {
  const a = normText(ref), b = normText(hyp);
  if (!a.length) return b.length ? 1 : 0;
  let prev = new Uint32Array(b.length + 1), cur = new Uint32Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length] / a.length;
}

function srgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

export interface PageMetrics {
  ssim: number;
  /** Share of dark reference ink still dark in the output. */
  inkRecall: number;
  /** Share of faint reference ink (grey 128..230) still visible in the output. */
  faintRecall: number;
  /** Share of clean-paper pixels that came out as ink-dark (noise, shadow residue). */
  falseInk: number;
  /** Output paper brightness: mean and spread (std) over clean-paper pixels. */
  paperMean: number;
  paperStd: number;
  /** Mean CIE76 colour difference on coloured reference regions; null when the page has none. */
  deltaE: number | null;
}

/** Compares an output page (already resized to the reference size) with the reference. */
export function compare(cv: CV, ref: RGBAImage, out: RGBAImage): PageMetrics {
  const W = ref.width, H = ref.height;
  const gr = gray(ref), go = gray(out);
  // Paper mask: reference pixels well away (4 px) from any ink.
  const ink = new cv.Mat(H, W, cv.CV_8UC1);
  const inkW = ink.data;
  for (let i = 0; i < W * H; i++) inkW[i] = gr[i] < 250 ? 255 : 0;
  const k = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(9, 9));
  cv.dilate(ink, ink, k);
  k.delete();
  const inkD = ink.data;
  let inkN = 0, inkHit = 0, faintN = 0, faintHit = 0, paperN = 0, falseN = 0, ps = 0, ps2 = 0;
  for (let i = 0; i < W * H; i++) {
    const r = gr[i], o = go[i];
    if (r < 128) { inkN++; if (o < 170) inkHit++; }
    else if (r < 230) { faintN++; if (o < 238) faintHit++; }
    if (inkD[i] === 0) {
      paperN++; ps += o; ps2 += o * o;
      if (o < 200) falseN++;
    }
  }
  ink.delete();
  const paperMean = ps / Math.max(1, paperN);
  const paperStd = Math.sqrt(Math.max(0, ps2 / Math.max(1, paperN) - paperMean ** 2));
  // SSIM at half resolution: tolerant to sub-pixel misregistration, still sees strokes.
  const hw = Math.floor(W / 2), hh = Math.floor(H / 2);
  const half = (g: Float32Array) => {
    const h = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      const i = 2 * y * W + 2 * x;
      h[y * hw + x] = (g[i] + g[i + 1] + g[i + W] + g[i + W + 1]) / 4;
    }
    return h;
  };
  const s = ssim(cv, half(gr), half(go), hw, hh);
  // Colour fidelity on 4x4-averaged cells where the reference is clearly coloured.
  let dE = 0, dN = 0;
  for (let y = 0; y + 4 <= H; y += 4) for (let x = 0; x + 4 <= W; x += 4) {
    let rr = 0, rg = 0, rb = 0, or = 0, og = 0, ob = 0;
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) {
      const j = ((y + dy) * W + x + dx) * 4;
      rr += ref.data[j]; rg += ref.data[j + 1]; rb += ref.data[j + 2];
      or += out.data[j]; og += out.data[j + 1]; ob += out.data[j + 2];
    }
    rr /= 16; rg /= 16; rb /= 16; or /= 16; og /= 16; ob /= 16;
    if (Math.max(rr, rg, rb) - Math.min(rr, rg, rb) < 60) continue;
    const a = srgbToLab(rr, rg, rb), b = srgbToLab(or, og, ob);
    dE += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    dN++;
  }
  return {
    ssim: s,
    inkRecall: inkHit / Math.max(1, inkN),
    faintRecall: faintN ? faintHit / faintN : 1,
    falseInk: falseN / Math.max(1, paperN),
    paperMean,
    paperStd,
    deltaE: dN > 200 ? dE / dN : null,
  };
}

/** Mean corner distance as a percentage of the page diagonal in the capture. */
export function cornerError(found: Quad, truth: Quad): number {
  const diag = Math.hypot(truth[2].x - truth[0].x, truth[2].y - truth[0].y);
  let s = 0;
  for (let i = 0; i < 4; i++) s += Math.hypot(found[i].x - truth[i].x, found[i].y - truth[i].y);
  return (100 * s) / 4 / diag;
}

/**
 * Registers an output page onto the reference with ECC (homography) at
 * reduced resolution, so small detection offsets (scored separately as
 * corner error) do not swamp the pixel-level quality metrics.
 */
export function register(cv: CV, ref: RGBAImage, out: RGBAImage): RGBAImage {
  const s = 0.25;
  const toSmall = (img: RGBAImage) => {
    const m = cv.matFromImageData(img), g = new cv.Mat(), sm = new cv.Mat(), f = new cv.Mat();
    cv.cvtColor(m, g, cv.COLOR_RGBA2GRAY);
    cv.resize(g, sm, new cv.Size(Math.round(img.width * s), Math.round(img.height * s)), 0, 0, cv.INTER_AREA);
    cv.GaussianBlur(sm, sm, new cv.Size(3, 3), 0);
    sm.convertTo(f, cv.CV_32F);
    m.delete(); g.delete(); sm.delete();
    return f;
  };
  const a = toSmall(ref), b = toSmall(out);
  const warp = cv.Mat.eye(3, 3, cv.CV_32F);
  try {
    const crit = new cv.TermCriteria(cv.TermCriteria_COUNT + cv.TermCriteria_EPS, 100, 1e-6);
    cv.findTransformECC(a, b, warp, cv.MOTION_HOMOGRAPHY, crit, new cv.Mat(), 5);
  } catch {
    a.delete(); b.delete(); warp.delete();
    return out;
  }
  // Scale the small-image homography to full resolution: H_full = S^-1 H S.
  const w = Float32Array.from(warp.data32F); // copy: later allocations may detach heap views
  const H = [w[0], w[1], w[2] / s, w[3], w[4], w[5] / s, w[6] * s, w[7] * s, w[8]];
  // Keep the registration only if it actually improves correlation with the reference.
  const ncc = (x: CV, y: CV) => {
    const r = new cv.Mat();
    cv.matchTemplate(x, y, r, cv.TM_CCOEFF_NORMED);
    const v = r.data32F[0];
    r.delete();
    return v;
  };
  const Hs = cv.matFromArray(3, 3, cv.CV_32F, Array.from(w));
  const bw = new cv.Mat();
  cv.warpPerspective(b, bw, Hs, new cv.Size(a.cols, a.rows), cv.INTER_LINEAR | cv.WARP_INVERSE_MAP, cv.BORDER_REPLICATE);
  const better = ncc(a, bw) > ncc(a, b);
  Hs.delete(); bw.delete();
  if (!better) { a.delete(); b.delete(); warp.delete(); return out; }
  const Hm = cv.matFromArray(3, 3, cv.CV_32F, H);
  const src = cv.matFromImageData(out), dst = new cv.Mat();
  cv.warpPerspective(src, dst, Hm, new cv.Size(ref.width, ref.height), cv.INTER_LINEAR | cv.WARP_INVERSE_MAP, cv.BORDER_REPLICATE);
  const res: RGBAImage = { width: ref.width, height: ref.height, data: new Uint8ClampedArray(dst.data) };
  [a, b, warp, Hm, src, dst].forEach((m) => m.delete());
  return res;
}

/**
 * OCR word error, independent of reading order (multi-column pages and
 * tables are read in different orders by OCR): 1 - F1 of the word multisets.
 */
export function wordError(ref: string, hyp: string): number {
  const toks = (s: string) => normText(s).split(' ').map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
  const a = toks(ref), b = toks(hyp);
  if (!a.length) return b.length ? 1 : 0;
  const count = new Map<string, number>();
  for (const w of a) count.set(w, (count.get(w) ?? 0) + 1);
  let hit = 0;
  for (const w of b) {
    const c = count.get(w) ?? 0;
    if (c > 0) { hit++; count.set(w, c - 1); }
  }
  const p = b.length ? hit / b.length : 0, r = hit / a.length;
  return p + r ? 1 - (2 * p * r) / (p + r) : 1;
}
