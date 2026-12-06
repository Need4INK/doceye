// Detection-only benchmark: live preview (480 px, no refinement) and final
// still (full resolution, refined) on every synthetic capture.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { loadCV } from '../src/engine/cv';
import { detectPage } from '../src/engine/detect';
import type { Quad } from '../src/engine/types';
import { readImage, resizeTo } from './io';
import { cornerError } from './metrics';

const SYN = 'dataset/synth';
const cv = await loadCV();
const caps = (await readdir(SYN)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
type R = { cap: string; condition: string; liveErr: number; liveMs: number; finalErr: number; finalMs: number };
const rows: R[] = [];
for (const cap of caps) {
  const meta = JSON.parse(await readFile(`${SYN}/${cap}.json`, 'utf8'));
  const full = await readImage(`${SYN}/${cap}.jpg`);
  const side = Number(process.env.LIVE_SIDE ?? 640);
  const s = side / Math.max(full.width, full.height);
  const small = resizeTo(full, Math.round(full.width * s), Math.round(full.height * s));
  let t = performance.now();
  const live = detectPage(cv, small, { maxSide: side, refine: false });
  const liveMs = performance.now() - t;
  const liveQuad = live.quad.map((p) => ({ x: p.x / s, y: p.y / s })) as Quad;
  t = performance.now();
  const fin = detectPage(cv, full);
  const finalMs = performance.now() - t;
  const r = { cap, condition: meta.condition, liveErr: live.detected ? cornerError(liveQuad, meta.quad) : 100, liveMs, finalErr: fin.detected ? cornerError(fin.quad, meta.quad) : 100, finalMs };
  rows.push(r);
  console.log(`${cap.padEnd(28)} live ${r.liveErr.toFixed(2)}% ${liveMs.toFixed(0)}ms  final ${r.finalErr.toFixed(2)}% ${finalMs.toFixed(0)}ms`);
}
const conds = [...new Set(rows.map((r) => r.condition))];
let md = '| Condition | Live found | Live corner err | Live ms | Final found | Final corner err | Final ms |\n|---|---|---|---|---|---|---|\n';
const line = (name: string, rs: R[]) => {
  const ok = (e: number) => e < 1;
  const m = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const lf = rs.filter((r) => ok(r.liveErr)), ff = rs.filter((r) => ok(r.finalErr));
  return `| ${name} | ${lf.length}/${rs.length} | ${m(lf.map((r) => r.liveErr)).toFixed(2)}% | ${m(rs.map((r) => r.liveMs)).toFixed(0)} | ${ff.length}/${rs.length} | ${m(ff.map((r) => r.finalErr)).toFixed(3)}% | ${m(rs.map((r) => r.finalMs)).toFixed(0)} |\n`;
};
for (const c of conds) md += line(c, rows.filter((r) => r.condition === c));
md += line('**all**', rows);
await mkdir('bench-out', { recursive: true });
await writeFile('bench-out/detect.md', md);
console.log('\n' + md);
