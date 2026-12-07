import type { RGBAImage } from './types';

export type Rotation = 0 | 90 | 180 | 270;

/** Ink mask (1 = dark) of a finished page, downscaled so its long side is `side`. */
function inkMask(img: RGBAImage, side: number): { w: number; h: number; m: Uint8Array } {
  const s = Math.min(1, side / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
  const lum = new Float32Array(w * h);
  // Box-average downscale.
  const cnt = new Float32Array(w * h);
  const d = img.data;
  for (let y = 0; y < img.height; y++) {
    const ty = Math.min(h - 1, Math.floor(y * s));
    for (let x = 0; x < img.width; x++) {
      const tx = Math.min(w - 1, Math.floor(x * s));
      const i = (y * img.width + x) * 4;
      lum[ty * w + tx] += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      cnt[ty * w + tx]++;
    }
  }
  // Global threshold halfway between paper and ink levels.
  const hist = new Uint32Array(256);
  for (let i = 0; i < w * h; i++) { lum[i] /= cnt[i]; hist[Math.min(255, lum[i] | 0)]++; }
  let acc = 0, paper = 255;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > 0.5 * w * h) { paper = v; break; } }
  const t = paper * 0.62;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) m[i] = lum[i] < t ? 1 : 0;
  return { w, h, m };
}

/**
 * Share of characters whose nearest neighbour lies horizontally: letters in
 * a line sit closer together than lines do, so upright (or upside-down) text
 * scores well above 0.5 and sideways text well below.
 */
function horizontalNeighbourShare(w: number, h: number, m: Uint8Array): { share: number; n: number; text: Uint8Array } {
  // Connected components (4-connectivity) with union-find.
  const lab = new Int32Array(w * h).fill(-1);
  const parent: number[] = [];
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!m[i]) continue;
    const l = x > 0 ? lab[i - 1] : -1, u = y > 0 ? lab[i - w] : -1;
    if (l < 0 && u < 0) { lab[i] = parent.length; parent.push(parent.length); }
    else if (l >= 0 && u >= 0) { const a = find(l), b = find(u); lab[i] = a; if (a !== b) parent[b] = a; }
    else lab[i] = l >= 0 ? l : u;
  }
  const n = parent.length;
  const x0 = new Int32Array(n).fill(w), x1 = new Int32Array(n).fill(-1), y0 = new Int32Array(n).fill(h), y1 = new Int32Array(n).fill(-1), area = new Int32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (lab[i] < 0) continue;
    const r = find(lab[i]);
    area[r]++;
    if (x < x0[r]) x0[r] = x; if (x > x1[r]) x1[r] = x; if (y < y0[r]) y0[r] = y; if (y > y1[r]) y1[r] = y;
  }
  const cx: number[] = [], cy: number[] = [];
  const keep = new Uint8Array(n);
  for (let r = 0; r < n; r++) {
    if (parent[r] !== r || area[r] < 6) continue;
    const bw = x1[r] - x0[r] + 1, bh = y1[r] - y0[r] + 1;
    if (bw > 60 || bh > 60 || bw < 2 || bh < 2) continue;
    keep[r] = 1;
    cx.push((x0[r] + x1[r]) / 2); cy.push((y0[r] + y1[r]) / 2);
  }
  // Character-sized components only: rules, frames and pictures removed.
  const text = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (lab[i] >= 0 && keep[find(lab[i])]) text[i] = 1;
  const k = cx.length;
  if (k < 20) return { share: 0.5, n: k, text };
  // Grid buckets for nearest-neighbour search.
  const cell = 24, gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const grid: number[][] = Array.from({ length: gw * gh }, () => []);
  for (let i = 0; i < k; i++) grid[Math.floor(cy[i] / cell) * gw + Math.floor(cx[i] / cell)].push(i);
  let hor = 0, tot = 0;
  for (let i = 0; i < k; i++) {
    const gx = Math.floor(cx[i] / cell), gy = Math.floor(cy[i] / cell);
    let best = Infinity, bdx = 0, bdy = 0;
    for (let yy = Math.max(0, gy - 1); yy <= Math.min(gh - 1, gy + 1); yy++) for (let xx = Math.max(0, gx - 1); xx <= Math.min(gw - 1, gx + 1); xx++) {
      for (const j of grid[yy * gw + xx]) {
        if (j === i) continue;
        const dx = cx[j] - cx[i], dy = cy[j] - cy[i], d = dx * dx + dy * dy;
        if (d < best) { best = d; bdx = dx; bdy = dy; }
      }
    }
    if (best === Infinity) continue;
    tot++;
    if (Math.abs(bdx) > Math.abs(bdy)) hor++;
  }
  return { share: tot ? hor / tot : 0.5, n: tot, text };
}

/**
 * Ascender vs descender balance of the text lines in vertical strips of the
 * mask: Latin text has far more ink above the x-height band than below the
 * baseline. Returns (above - below) / (above + below); negative = upside down.
 */
function ascenderBalance(w: number, h: number, m: Uint8Array): { balance: number; lines: number } {
  const strips = 4;
  let above = 0, below = 0, lines = 0;
  const sw = Math.floor(w / strips);
  const row = new Float64Array(h);
  for (let s = 0; s < strips; s++) {
    const x0 = s * sw, x1 = s === strips - 1 ? w : x0 + sw;
    for (let y = 0; y < h; y++) {
      let c = 0;
      for (let x = x0; x < x1; x++) c += m[y * w + x];
      row[y] = c;
    }
    const minInk = 0.01 * (x1 - x0);
    let y = 0;
    while (y < h) {
      if (row[y] <= minInk) { y++; continue; }
      const start = y;
      while (y < h && row[y] > minInk) y++;
      const end = y; // [start, end)
      const lh = end - start;
      if (lh < 5 || lh > 80) continue;
      let peak = 0;
      for (let k = start; k < end; k++) peak = Math.max(peak, row[k]);
      let c0 = -1, c1 = -1;
      for (let k = start; k < end; k++) if (row[k] >= 0.5 * peak) { if (c0 < 0) c0 = k; c1 = k; }
      if (c0 < 0 || c1 - c0 + 1 > 0.8 * lh) continue; // no x-height band (digits, rules)
      let a = 0, b = 0;
      for (let k = start; k < c0; k++) a += row[k];
      for (let k = c1 + 1; k < end; k++) b += row[k];
      above += a; below += b; lines++;
    }
  }
  const tot = above + below;
  return { balance: tot > 0 ? (above - below) / tot : 0, lines };
}

function rotateMask(w: number, h: number, m: Uint8Array): { w: number; h: number; m: Uint8Array } {
  // 90° clockwise.
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + (h - 1 - y)] = m[y * w + x];
  return { w: h, h: w, m: out };
}

export interface OrientationResult {
  /** Clockwise rotation that makes the page upright. */
  rotation: Rotation;
  /** 0..1; 0 when there is no usable text. */
  confidence: number;
}

/** Finds the clockwise rotation that puts the text of a finished page upright. */
export function detectOrientation(img: RGBAImage): OrientationResult {
  let { w, h, m } = inkMask(img, 1600);
  const hn = horizontalNeighbourShare(w, h, m);
  m = hn.text;
  if (hn.n < 20) return { rotation: 0, confidence: 0 };
  // Sideways text is decided by the neighbour test alone; which of the two
  // sideways turns is right comes from the ascender test, as a best guess
  // when it is weak (sideways is wrong either way).
  const sideways = hn.share < 0.35;
  if (sideways) ({ w, h, m } = rotateMask(w, h, m));
  const base: Rotation = sideways ? 90 : 0;
  const { balance, lines } = ascenderBalance(w, h, m);
  const flipSure = lines >= 3 && balance < -0.15;
  const flip = sideways ? lines >= 3 && balance < 0 : flipSure;
  const rotation = ((base + (flip ? 180 : 0)) % 360) as Rotation;
  const axisConf = Math.min(1, Math.abs(hn.share - 0.5) * 4);
  const confidence = Math.min(axisConf, lines >= 3 ? Math.min(1, Math.abs(balance) * 2) : 0.5);
  return { rotation, confidence };
}
