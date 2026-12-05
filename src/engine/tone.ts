import type { CV } from './cv';
import type { FloatRGB } from './illumination';
import type { RGBAImage } from './types';

export interface ToneOptions {
  /** Normalised level at and above which pixels become pure white (paper). */
  whitePoint: number;
  /** Gamma > 1 darkens mid-tones (faint strokes become more legible). */
  gamma: number;
  /** Unsharp-mask amount on luminance; 0 disables. */
  sharpenAmount: number;
  /** Unsharp-mask sigma in pixels at 300 DPI. */
  sharpenSigma: number;
}

export const DEFAULT_TONE: ToneOptions = { whitePoint: 0.9, gamma: 1.25, sharpenAmount: 0.6, sharpenSigma: 1.0 };

export function luminance(img: FloatRGB): Float32Array {
  const n = img.width * img.height;
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = 0.299 * img.r[i] + 0.587 * img.g[i] + 0.114 * img.b[i];
  return y;
}

function gaussian(cv: CV, data: Float32Array, W: number, H: number, sigma: number): Float32Array {
  const m = cv.matFromArray(H, W, cv.CV_32FC1, data);
  const o = new cv.Mat();
  cv.GaussianBlur(m, o, new cv.Size(0, 0), sigma, sigma, cv.BORDER_REPLICATE);
  const out = new Float32Array(o.data32F);
  m.delete();
  o.delete();
  return out;
}

/** Adds high-pass luminance detail to all channels equally (no colour fringes). */
export function sharpen(cv: CV, img: FloatRGB, amount: number, sigma: number): FloatRGB {
  if (amount <= 0) return img;
  const Y = luminance(img);
  const blur = gaussian(cv, Y, img.width, img.height, sigma);
  const n = Y.length;
  const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = amount * (Y[i] - blur[i]);
    r[i] = img.r[i] + d; g[i] = img.g[i] + d; b[i] = img.b[i] + d;
  }
  return { width: img.width, height: img.height, r, g, b };
}

/** Smooths chroma only (Cb/Cr), which removes colour noise without touching text edges. */
export function denoiseChroma(cv: CV, img: FloatRGB, sigma: number): FloatRGB {
  const { width: W, height: H } = img;
  const n = W * H;
  const Y = luminance(img);
  const cb = new Float32Array(n), cr = new Float32Array(n);
  for (let i = 0; i < n; i++) { cb[i] = img.b[i] - Y[i]; cr[i] = img.r[i] - Y[i]; }
  const cbs = gaussian(cv, cb, W, H, sigma), crs = gaussian(cv, cr, W, H, sigma);
  const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    r[i] = Y[i] + crs[i];
    b[i] = Y[i] + cbs[i];
    g[i] = (Y[i] - 0.299 * r[i] - 0.114 * b[i]) / 0.587;
  }
  return { width: W, height: H, r, g, b };
}

/** Black point: a low percentile of the darkest pixels, capped so light pages are not crushed. */
function blackPoint(Y: Float32Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < Y.length; i += 3) hist[Math.max(0, Math.min(255, Y[i] | 0))]++;
  const total = Math.ceil(Y.length / 3);
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= total * 0.002) return Math.min(0.35, v / 255);
  }
  return 0;
}

function curve(v: number, b: number, w: number, gamma: number): number {
  const t = Math.max(0, Math.min(1, (v - b) / (w - b)));
  return Math.pow(t, gamma) * 255;
}

export function toneColor(img: FloatRGB, o: ToneOptions): RGBAImage {
  const { width: W, height: H } = img;
  const Y = luminance(img);
  const b = blackPoint(Y);
  const lut = new Uint8ClampedArray(1024);
  for (let i = 0; i < 1024; i++) lut[i] = curve(i / 1023 / 0.95, b, o.whitePoint, o.gamma);
  const out = new Uint8ClampedArray(W * H * 4);
  const idx = (v: number) => Math.max(0, Math.min(1023, Math.round((v / 255) * 0.95 * 1023)));
  for (let i = 0, j = 0; i < W * H; i++, j += 4) {
    out[j] = lut[idx(img.r[i])];
    out[j + 1] = lut[idx(img.g[i])];
    out[j + 2] = lut[idx(img.b[i])];
    out[j + 3] = 255;
  }
  return { width: W, height: H, data: out };
}

export function toneGray(img: FloatRGB, o: ToneOptions): RGBAImage {
  const { width: W, height: H } = img;
  const Y = luminance(img);
  const b = blackPoint(Y);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let i = 0, j = 0; i < W * H; i++, j += 4) {
    const v = curve(Y[i] / 255, b, o.whitePoint, o.gamma);
    out[j] = out[j + 1] = out[j + 2] = v;
    out[j + 3] = 255;
  }
  return { width: W, height: H, data: out };
}

/**
 * Sauvola local threshold on the flattened luminance, using integral images.
 * Window ~ 1/100 of the long side (about 35 px at 300 DPI A4).
 */
export function toneBW(img: FloatRGB, k = 0.2): RGBAImage {
  const { width: W, height: H } = img;
  const Y = luminance(img);
  const S = new Float64Array((W + 1) * (H + 1)), S2 = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let rs = 0, rs2 = 0;
    for (let x = 0; x < W; x++) {
      const v = Y[y * W + x];
      rs += v; rs2 += v * v;
      const k1 = (y + 1) * (W + 1) + x + 1;
      S[k1] = S[k1 - (W + 1)] + rs;
      S2[k1] = S2[k1 - (W + 1)] + rs2;
    }
  }
  const r = Math.max(7, Math.round(Math.max(W, H) / 200));
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      const a = y0 * (W + 1) + x0, bb = y0 * (W + 1) + x1, c = y1 * (W + 1) + x0, d = y1 * (W + 1) + x1;
      const cnt = (x1 - x0) * (y1 - y0);
      const mean = (S[d] - S[bb] - S[c] + S[a]) / cnt;
      const varr = Math.max(0, (S2[d] - S2[bb] - S2[c] + S2[a]) / cnt - mean * mean);
      const t = mean * (1 + k * (Math.sqrt(varr) / 128 - 1));
      // Flattened paper is ~255; never mark near-paper pixels as ink.
      const v = Y[y * W + x] > Math.min(t, 0.82 * 255) ? 255 : 0;
      const j = (y * W + x) * 4;
      out[j] = out[j + 1] = out[j + 2] = v;
      out[j + 3] = 255;
    }
  }
  return { width: W, height: H, data: out };
}

/** True when the flattened page carries meaningful colour (stamps, highlights, photos, logos). */
export function hasColor(img: FloatRGB): boolean {
  const { width: W, height: H } = img;
  const step = 4;
  let colored = 0, total = 0;
  for (let y = 0; y + step <= H; y += step) {
    for (let x = 0; x + step <= W; x += step) {
      // Average a step x step cell to suppress sensor noise.
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) {
        const i = (y + dy) * W + x + dx;
        r += img.r[i]; g += img.g[i]; b += img.b[i];
      }
      const n = step * step;
      r /= n; g /= n; b /= n;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (chroma > 45 && Math.max(r, g, b) < 245) colored++;
      total++;
    }
  }
  return colored / total > 0.0015;
}

/**
 * Estimates sensor noise (std, as a share of white) on paper pixels of the
 * flattened page: robust MAD of a 3x3 high-pass, so text edges barely count.
 */
export function estimateNoise(cv: CV, img: FloatRGB): number {
  const { width: W, height: H } = img;
  const Y = luminance(img);
  const m = cv.matFromArray(H, W, cv.CV_32FC1, Y);
  const b = new cv.Mat();
  cv.blur(m, b, new cv.Size(3, 3));
  const bd = new Float32Array(b.data32F);
  m.delete(); b.delete();
  const res: number[] = [];
  for (let i = 0; i < W * H; i += 7) {
    if (Y[i] > 200) res.push(Math.abs(Y[i] - bd[i]));
  }
  if (res.length < 1000) return 0;
  res.sort((a, c) => a - c);
  const mad = res[Math.floor(res.length / 2)];
  // MAD -> std for Gaussian noise; the 3x3 box keeps 8/9 of the noise variance.
  return (1.4826 * mad) / Math.sqrt(8 / 9) / 255;
}

/** Edge-preserving luminance denoise (bilateral), applied equally to all channels. */
export function denoiseLuma(cv: CV, img: FloatRGB, noise: number): FloatRGB {
  const { width: W, height: H } = img;
  const Y = luminance(img);
  const m = cv.matFromArray(H, W, cv.CV_32FC1, Y);
  const o = new cv.Mat();
  cv.bilateralFilter(m, o, 7, 2.5 * noise * 255, 2.0, cv.BORDER_REPLICATE);
  const f = new Float32Array(o.data32F);
  m.delete(); o.delete();
  const n = W * H;
  const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = f[i] - Y[i];
    r[i] = img.r[i] + d; g[i] = img.g[i] + d; b[i] = img.b[i] + d;
  }
  return { width: W, height: H, r, g, b };
}
