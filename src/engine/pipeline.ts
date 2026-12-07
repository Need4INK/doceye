import { detectOrientation } from './orientation';
import type { CV } from './cv';
import { detectPage } from './detect';
import { choosePageSize, recoverAspect } from './geometry';
import { flatten, type FloatRGB } from './illumination';
import { DEFAULT_TONE, denoiseChroma, denoiseLuma, estimateNoise, hasColor, sharpen, toneBW, toneColor, toneGray, type ToneOptions } from './tone';
import type { ProcessResult, Quad, Recipe, RGBAImage } from './types';

export const ENGINE_VERSION = '0.4.0';

export interface EngineOptions {
  flatten: boolean;
  fineFlatten: boolean;
  /** Pixel-scale correction near hard shadow edges. */
  shadowResidual: boolean;
  tone: ToneOptions;
  chromaDenoiseSigma: number;
  /** Adapt denoising, sharpening and white point to the measured noise. */
  adaptiveNoise: boolean;
  /** Turn sideways / upside-down pages upright from their text. */
  autoOrient: boolean;
}

export const DEFAULT_OPTIONS: EngineOptions = {
  flatten: true,
  fineFlatten: true,
  shadowResidual: true,
  tone: DEFAULT_TONE,
  chromaDenoiseSigma: 1.5,
  adaptiveNoise: true,
  autoOrient: true,
};

function rectify(cv: CV, img: RGBAImage, q: Quad, width: number, height: number): FloatRGB {
  const src = cv.matFromImageData(img);
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, q.flatMap((p) => [p.x, p.y]));
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width, 0, width, height, 0, height]);
  const M = cv.getPerspectiveTransform(from, to);
  const dst = new cv.Mat();
  // Strong downscaling (very high-res captures) needs pre-filtering to avoid aliasing.
  const srcW = Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y);
  const ratio = srcW / width;
  let input = src;
  if (ratio > 1.6) {
    input = new cv.Mat();
    const s = 0.5 * (ratio - 1);
    cv.GaussianBlur(src, input, new cv.Size(0, 0), s, s);
  }
  cv.warpPerspective(input, dst, M, new cv.Size(width, height), cv.INTER_CUBIC, cv.BORDER_REPLICATE);
  const n = width * height;
  const out: FloatRGB = { width, height, r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n) };
  const d = dst.data;
  for (let i = 0, j = 0; i < n; i++, j += 4) { out.r[i] = d[j]; out.g[i] = d[j + 1]; out.b[i] = d[j + 2]; }
  if (input !== src) input.delete();
  [src, from, to, M, dst].forEach((m) => m.delete());
  return out;
}

function rotate(img: RGBAImage, deg: Recipe['rotation']): RGBAImage {
  if (deg === 0) return img;
  const { width: W, height: H, data } = img;
  const swap = deg !== 180;
  const w2 = swap ? H : W, h2 = swap ? W : H;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let nx: number, ny: number;
    if (deg === 90) { nx = H - 1 - y; ny = x; } else if (deg === 180) { nx = W - 1 - x; ny = H - 1 - y; } else { nx = y; ny = W - 1 - x; }
    const s = (y * W + x) * 4, t = (ny * w2 + nx) * 4;
    out[t] = data[s]; out[t + 1] = data[s + 1]; out[t + 2] = data[s + 2]; out[t + 3] = data[s + 3];
  }
  return { width: w2, height: h2, data: out };
}

/** Original capture + recipe -> finished page. Pure: the original is never modified. */
export function processPage(cv: CV, img: RGBAImage, recipe: Recipe, opts: EngineOptions = DEFAULT_OPTIONS): ProcessResult {
  const t: Record<string, number> = {};
  let t0 = performance.now();
  const lap = (name: string) => { const n = performance.now(); t[name] = Math.round(n - t0); t0 = n; };

  let quad = recipe.quad;
  let detected = !!quad, detectionScore = quad ? 1 : 0;
  if (!quad) {
    const d = detectPage(cv, img);
    quad = d.quad; detected = d.detected; detectionScore = d.score;
  }
  lap('detect');
  const { aspect, focal } = recoverAspect(quad, img.width, img.height);
  const { width, height, page } = choosePageSize(aspect, quad);
  let f = rectify(cv, img, quad, width, height);
  lap('rectify');
  if (opts.flatten) f = flatten(cv, f, opts.fineFlatten, opts.shadowResidual);
  lap('flatten');
  const mode = recipe.mode === 'auto' ? (hasColor(f) ? 'color' : 'gray') : recipe.mode;
  let tone = opts.tone;
  let noise = 0;
  if (opts.adaptiveNoise) {
    noise = estimateNoise(cv, f);
    if (noise > 0.012) f = denoiseLuma(cv, f, noise);
    // Noisy captures: sharpen less and whiten paper more aggressively.
    tone = {
      ...tone,
      sharpenAmount: tone.sharpenAmount * Math.max(0, Math.min(1, 1 - (noise - 0.01) / 0.04)),
      whitePoint: Math.min(tone.whitePoint, 1 - 2.5 * noise),
    };
  }
  // Sharpening radius scales with resolution relative to 300 DPI.
  const sigma = tone.sharpenSigma * (page.dpi / 300);
  if (mode !== 'bw') f = sharpen(cv, f, tone.sharpenAmount, sigma);
  if (mode === 'color' && opts.chromaDenoiseSigma > 0) f = denoiseChroma(cv, f, opts.chromaDenoiseSigma);
  lap('enhance');
  let out = mode === 'color' ? toneColor(f, tone) : mode === 'gray' ? toneGray(f, tone) : toneBW(f);
  let orientation = 0;
  if (opts.autoOrient) {
    orientation = detectOrientation(out).rotation;
  }
  out = rotate(out, ((orientation + recipe.rotation) % 360) as Recipe['rotation']);
  lap('tone');
  return {
    image: out,
    mode,
    quad,
    page,
    info: { detected, detectionScore, focalEstimate: focal, aspect, noise, orientation, timingsMs: t },
  };
}
