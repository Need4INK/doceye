import type { CV } from './cv';

/**
 * Planar float image, channels 0..2 = R,G,B in 0..255.
 * Used inside the engine to avoid repeated 8-bit rounding between stages.
 */
export interface FloatRGB {
  width: number;
  height: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
}

export interface FlattenOptions {
  /** Block size as a fraction of the page's long side. */
  blockFrac: number;
  /** Minimum share of near-paper pixels for a block to count as paper. */
  minPaperFrac: number;
  /** Maximum rg-chromaticity distance from the global paper colour. */
  maxChromaDist: number;
}

export const COARSE: FlattenOptions = { blockFrac: 1 / 40, minPaperFrac: 0.3, maxChromaDist: 0.05 };
export const FINE: FlattenOptions = { blockFrac: 1 / 110, minPaperFrac: 0.45, maxChromaDist: 0.04 };

interface Grid {
  gw: number;
  gh: number;
  B: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  valid: Uint8Array;
}

/**
 * Estimates the paper's appearance (illumination x paper colour) per block.
 * A block counts as paper when a large share of its pixels sit near its
 * bright end (paper with some ink) and that bright end has the global paper
 * chromaticity. Blocks inside photos, filled colour areas or off-page
 * regions fail one of the two tests and are filled from neighbouring paper.
 */
function paperGrid(img: FloatRGB, o: FlattenOptions): Grid {
  const { width: W, height: H } = img;
  const B = Math.max(8, Math.round(Math.max(W, H) * o.blockFrac));
  const gw = Math.ceil(W / B), gh = Math.ceil(H / B);
  const n = gw * gh;
  const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  const frac = new Float32Array(n), lum = new Float32Array(n);
  const hist = new Uint32Array(256);
  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      hist.fill(0);
      const x0 = bx * B, y0 = by * B, x1 = Math.min(W, x0 + B), y1 = Math.min(H, y0 + B);
      let count = 0;
      for (let y = y0; y < y1; y++) {
        let i = y * W + x0;
        for (let x = x0; x < x1; x++, i++) {
          const Y = 0.299 * img.r[i] + 0.587 * img.g[i] + 0.114 * img.b[i];
          hist[Math.max(0, Math.min(255, Y | 0))]++;
          count++;
        }
      }
      // 95th percentile of luminance.
      let acc = 0, p95 = 255;
      for (let v = 255; v >= 0; v--) {
        acc += hist[v];
        if (acc >= count * 0.05) { p95 = v; break; }
      }
      const lo = p95 * 0.9;
      let near = 0;
      for (let v = Math.floor(lo); v <= 255; v++) near += hist[v];
      let sr = 0, sg = 0, sb = 0, sn = 0;
      const hi = p95 * 0.96;
      for (let y = y0; y < y1; y++) {
        let i = y * W + x0;
        for (let x = x0; x < x1; x++, i++) {
          const Y = 0.299 * img.r[i] + 0.587 * img.g[i] + 0.114 * img.b[i];
          if (Y >= hi) { sr += img.r[i]; sg += img.g[i]; sb += img.b[i]; sn++; }
        }
      }
      const k = by * gw + bx;
      sn = Math.max(1, sn);
      r[k] = sr / sn; g[k] = sg / sn; b[k] = sb / sn;
      frac[k] = near / count;
      lum[k] = p95;
    }
  }
  // Global paper chromaticity from the brightest, most paper-like blocks.
  const idx = [...Array(n).keys()].filter((k) => frac[k] >= o.minPaperFrac).sort((a, c) => lum[c] - lum[a]);
  const top = idx.slice(0, Math.max(1, Math.floor(idx.length * 0.5)));
  const chrom = (k: number) => {
    const s = r[k] + g[k] + b[k] + 1e-3;
    return [r[k] / s, g[k] / s];
  };
  const crs = top.map((k) => chrom(k)[0]).sort((a, c) => a - c);
  const cgs = top.map((k) => chrom(k)[1]).sort((a, c) => a - c);
  const cr0 = crs[Math.floor(crs.length / 2)] ?? 1 / 3, cg0 = cgs[Math.floor(cgs.length / 2)] ?? 1 / 3;
  const valid = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const [cr, cg] = chrom(k);
    valid[k] = frac[k] >= o.minPaperFrac && Math.hypot(cr - cr0, cg - cg0) <= o.maxChromaDist && lum[k] > 20 ? 1 : 0;
  }
  return { gw, gh, B, r, g, b, valid };
}

/** Fills invalid cells from valid neighbours, ring by ring. */
function fillGrid(grid: Grid) {
  const { gw, gh, valid } = grid;
  const chans = [grid.r, grid.g, grid.b];
  let known = valid.slice();
  if (!known.some((v) => v)) {
    for (const c of chans) c.fill(Math.max(...c));
    return;
  }
  for (let guard = 0; guard < gw + gh; guard++) {
    const next = known.slice();
    let changed = false;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const k = y * gw + x;
        if (known[k]) continue;
        let s0 = 0, s1 = 0, s2 = 0, w = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
            const j = yy * gw + xx;
            if (!known[j]) continue;
            const wt = dx && dy ? 0.7 : 1;
            s0 += chans[0][j] * wt; s1 += chans[1][j] * wt; s2 += chans[2][j] * wt; w += wt;
          }
        }
        if (w > 0) {
          chans[0][k] = s0 / w; chans[1][k] = s1 / w; chans[2][k] = s2 / w;
          next[k] = 1;
          changed = true;
        }
      }
    }
    known = next;
    if (!changed) break;
  }
}

function median3(grid: Grid) {
  const { gw, gh } = grid;
  for (const c of [grid.r, grid.g, grid.b]) {
    const src = c.slice();
    const buf: number[] = [];
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        buf.length = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(gw - 1, Math.max(0, x + dx)), yy = Math.min(gh - 1, Math.max(0, y + dy));
          buf.push(src[yy * gw + xx]);
        }
        buf.sort((a, b) => a - b);
        c[y * gw + x] = buf[4];
      }
    }
  }
}

/** Upsamples one grid channel to full resolution with bicubic interpolation centred on blocks. */
function upsample(cv: CV, ch: Float32Array, grid: Grid, W: number, H: number): Float32Array {
  const { gw, gh, B } = grid;
  // Pad by one cell (edge replicate) so interpolation reaches the page border smoothly.
  const small = new cv.Mat(gh + 2, gw + 2, cv.CV_32FC1);
  const sd = small.data32F;
  for (let y = -1; y <= gh; y++) for (let x = -1; x <= gw; x++) {
    const sx = Math.min(gw - 1, Math.max(0, x)), sy = Math.min(gh - 1, Math.max(0, y));
    sd[(y + 1) * (gw + 2) + (x + 1)] = ch[sy * gw + sx];
  }
  const big = new cv.Mat();
  cv.resize(small, big, new cv.Size((gw + 2) * B, (gh + 2) * B), 0, 0, cv.INTER_CUBIC);
  small.delete();
  const out = new Float32Array(W * H);
  const bw = (gw + 2) * B;
  const bd = big.data32F; // no WASM allocations below, so the view stays valid
  for (let y = 0; y < H; y++) {
    const row = (y + B) * bw + B;
    out.set(bd.subarray(row, row + W), y * W);
  }
  big.delete();
  return out;
}

/** Divides the image by its estimated paper field: flat illumination, paper -> white, colour cast removed. */
export function flattenOnce(cv: CV, img: FloatRGB, o: FlattenOptions, strength = 1, gridOut?: { grid?: Grid }): FloatRGB {
  const grid = paperGrid(img, o);
  if (gridOut) gridOut.grid = grid;
  fillGrid(grid);
  median3(grid);
  const { width: W, height: H } = img;
  const out: FloatRGB = { width: W, height: H, r: new Float32Array(W * H), g: new Float32Array(W * H), b: new Float32Array(W * H) };
  const pairs: [Float32Array, Float32Array, Float32Array][] = [
    [img.r, grid.r, out.r], [img.g, grid.g, out.g], [img.b, grid.b, out.b],
  ];
  for (const [src, gch, dst] of pairs) {
    const field = upsample(cv, gch, grid, W, H);
    for (let i = 0; i < W * H; i++) {
      const f = Math.max(8, field[i]);
      const gain = 255 / f;
      dst[i] = src[i] * (strength === 1 ? gain : 1 + (gain - 1) * strength);
    }
  }
  return out;
}

/**
 * Marks where the illumination field changes abruptly between neighbouring
 * blocks (cast-shadow edges). Returns a full-resolution weight in 0..1.
 */
function stepMask(cv: CV, grid: Grid, W: number, H: number, ratio = 1.12): Float32Array | null {
  const { gw, gh } = grid;
  const L = new Float32Array(gw * gh);
  for (let k = 0; k < gw * gh; k++) L[k] = 0.299 * grid.r[k] + 0.587 * grid.g[k] + 0.114 * grid.b[k];
  const m = new Float32Array(gw * gh);
  let any = false;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const k = y * gw + x;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
      const a = L[k], b = L[yy * gw + xx];
      if (Math.max(a, b) / Math.max(1, Math.min(a, b)) > ratio) { m[k] = 1; any = true; }
    }
  }
  if (!any) return null;
  // Grow by one block so the whole transition band is covered.
  const g2 = m.slice();
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    if (!m[y * gw + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < gw && yy < gh) g2[yy * gw + xx] = 1;
    }
  }
  return upsample(cv, g2, grid, W, H);
}

/**
 * Removes what is left of a hard shadow edge after block-based flattening.
 * Near illumination steps only, the local paper level is re-estimated at
 * pixel scale with a closing (max then min filter, which erases text strokes)
 * and divided out. Elsewhere the image is untouched, so grey fills and
 * photos are not whitened.
 */
function flattenResidual(cv: CV, img: FloatRGB, mask: Float32Array): FloatRGB {
  const { width: W, height: H } = img;
  const n = W * H;
  const r = Math.max(3, Math.round(Math.max(W, H) * 0.004));
  const k = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(2 * r + 1, 2 * r + 1));
  // Closing per channel: the local paper colour with ink removed.
  const close = (ch: Float32Array) => {
    const m = cv.matFromArray(H, W, cv.CV_32FC1, ch);
    cv.morphologyEx(m, m, cv.MORPH_CLOSE, k);
    cv.blur(m, m, new cv.Size(2 * r + 1, 2 * r + 1));
    const o = new Float32Array(m.data32F);
    m.delete();
    return o;
  };
  const Cr = close(img.r), Cg = close(img.g), Cb = close(img.b);
  k.delete();
  const out: FloatRGB = { width: W, height: H, r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    let gain = 1;
    const w = mask[i];
    if (w > 0.01) {
      const hi = Math.max(Cr[i], Cg[i], Cb[i]), lo = Math.min(Cr[i], Cg[i], Cb[i]);
      const p = (0.299 * Cr[i] + 0.587 * Cg[i] + 0.114 * Cb[i]) / 255;
      // Only neutral (paper-like) local levels darker than white get lifted;
      // highlights, stamps and colour fills keep their colour.
      if (p > 0.5 && p < 0.985 && (hi - lo) / Math.max(1, hi) < 0.08) gain = 1 + (1 / p - 1) * Math.min(1, w);
    }
    out.r[i] = img.r[i] * gain; out.g[i] = img.g[i] * gain; out.b[i] = img.b[i] * gain;
  }
  return out;
}

export function flatten(cv: CV, img: FloatRGB, fine: boolean, residual = true): FloatRGB {
  const holder: { grid?: Grid } = {};
  let out = flattenOnce(cv, img, COARSE, 1, holder);
  if (fine) out = flattenOnce(cv, out, FINE);
  if (residual && holder.grid) {
    const mask = stepMask(cv, holder.grid, img.width, img.height);
    if (mask) out = flattenResidual(cv, out, mask);
  }
  return out;
}
