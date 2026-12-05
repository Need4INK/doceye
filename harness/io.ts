import { createCanvas, loadImage } from '@napi-rs/canvas';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { RGBAImage } from '../src/engine/types';

export async function readImage(path: string): Promise<RGBAImage> {
  const img = await loadImage(await readFile(path));
  const c = createCanvas(img.width, img.height);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height);
  return { width: d.width, height: d.height, data: new Uint8ClampedArray(d.data.buffer, d.data.byteOffset, d.data.length) };
}

export function encode(img: RGBAImage, type: 'png' | 'jpeg' = 'png', quality = 92): Buffer {
  const c = createCanvas(img.width, img.height);
  const g = c.getContext('2d');
  const d = g.createImageData(img.width, img.height);
  d.data.set(img.data);
  g.putImageData(d, 0, 0);
  return type === 'png' ? c.toBuffer('image/png') : c.toBuffer('image/jpeg', quality);
}

export async function writeImage(path: string, img: RGBAImage, type: 'png' | 'jpeg' = 'png', quality = 92) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, encode(img, type, quality));
}

export function resizeTo(img: RGBAImage, w: number, h: number): RGBAImage {
  const src = createCanvas(img.width, img.height);
  const sg = src.getContext('2d');
  const d = sg.createImageData(img.width, img.height);
  d.data.set(img.data);
  sg.putImageData(d, 0, 0);
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  const o = g.getImageData(0, 0, w, h);
  return { width: w, height: h, data: new Uint8ClampedArray(o.data.buffer, o.data.byteOffset, o.data.length) };
}
