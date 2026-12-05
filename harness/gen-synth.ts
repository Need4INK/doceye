// Generates synthetic captures for every reference page x condition.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { loadCV } from '../src/engine/cv';
import { readImage, writeImage } from './io';
import { CONDITIONS, CAMERA, makeCapture } from './synth';

const REF = 'dataset/reference';
const OUT = 'dataset/synth';
const only = process.argv.slice(2);

const cv = await loadCV();
await mkdir(OUT, { recursive: true });
const ids = (await readdir(REF)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
for (const [pi, id] of ids.entries()) {
  const meta = JSON.parse(await readFile(`${REF}/${id}.json`, 'utf8'));
  const ref = await readImage(`${REF}/${id}.png`);
  for (const [ci, cond] of CONDITIONS.entries()) {
    const name = `${id}__${cond.name}`;
    if (only.length && !only.some((o) => name.includes(o))) continue;
    const t = Date.now();
    const { image, quad } = makeCapture(cv, ref, meta.widthMm, meta.heightMm, cond, 1000 + pi * 100 + ci);
    await writeImage(`${OUT}/${name}.jpg`, image, 'jpeg', 92);
    await writeFile(`${OUT}/${name}.json`, JSON.stringify({ page: id, condition: cond.name, quad, camera: CAMERA }, null, 2) + '\n');
    console.log(`${name} ${Date.now() - t} ms`);
  }
}
