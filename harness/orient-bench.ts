// Orientation check: each reference page rotated by 0/90/180/270 must be
// detected as needing the inverse rotation.
import { readdirSync } from 'node:fs';
import { detectOrientation, type Rotation } from '../src/engine/orientation';
import { readImage } from './io';
import type { RGBAImage } from '../src/engine/types';

function rot(img: RGBAImage, deg: Rotation): RGBAImage {
  if (deg === 0) return img;
  const { width: W, height: H, data } = img;
  const swap = deg !== 180, w2 = swap ? H : W, h2 = swap ? W : H;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [nx, ny] = deg === 90 ? [H - 1 - y, x] : deg === 180 ? [W - 1 - x, H - 1 - y] : [y, W - 1 - x];
    out.set(data.subarray((y * W + x) * 4, (y * W + x) * 4 + 4), (ny * w2 + nx) * 4);
  }
  return { width: w2, height: h2, data: out };
}

const dir = 'dataset/reference';
let ok = 0, n = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith('.png')).sort()) {
  const img = await readImage(`${dir}/${f}`);
  const res: string[] = [];
  for (const d of [0, 90, 180, 270] as Rotation[]) {
    const r = detectOrientation(rot(img, d));
    const want = ((360 - d) % 360) as Rotation;
    n++; if (r.rotation === want) ok++;
    res.push(`${d}:${r.rotation === want ? 'ok' : 'got ' + r.rotation}(${r.confidence.toFixed(2)})`);
  }
  console.log(f.padEnd(24), res.join('  '));
}
console.log(`${ok}/${n} correct`);
if (ok < n) process.exit(1);
