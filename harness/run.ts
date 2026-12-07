// Benchmark: runs pipeline variants on every capture, scores against the
// reference pages, and writes results.json, summary.md and report.html.
//   npm run bench               all synthetic captures
//   npm run bench -- --quick    small subset (CI)
//   npm run bench -- --variants engine,raw
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { cpus } from 'node:os';
import { spawnSync } from 'node:child_process';
import Tesseract from 'tesseract.js';
import { loadCV } from '../src/engine/cv';
import { DEFAULT_OPTIONS, ENGINE_VERSION, processPage, type EngineOptions } from '../src/engine/pipeline';
import type { Quad, Recipe, RGBAImage } from '../src/engine/types';
import { encode, readImage, resizeTo, writeImage } from './io';
import { wordError, compare, cornerError, register, type PageMetrics } from './metrics';

const args = process.argv.slice(2);
const arg = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const QUICK = args.includes('--quick');
const NO_OCR = args.includes('--no-ocr');
const OUT = arg('--out') ?? 'bench-out';
const REF = 'dataset/reference';
const SYN = 'dataset/synth';

type Variant = { name: string; desc: string; run: (cv: any, img: RGBAImage, truth: Quad) => ReturnType<typeof processPage> };
const identity: EngineOptions = { flatten: false, fineFlatten: false, shadowResidual: false, adaptiveNoise: false, tone: { whitePoint: 1, gamma: 1, sharpenAmount: 0, sharpenSigma: 1 }, chromaDenoiseSigma: 0, autoOrient: true };
const recipe = (quad?: Quad): Recipe => ({ engineVersion: ENGINE_VERSION, mode: 'auto', rotation: 0, quad });

const VARIANTS: Variant[] = [
  { name: 'raw', desc: 'Detect + perspective only (a cropped photo)', run: (cv, img) => processPage(cv, img, { ...recipe(), mode: 'color' }, identity) },
  {
    name: 'otsu', desc: 'Detect + perspective + global Otsu B&W (classic scanner filter)', run: (cv, img) => {
      const r = processPage(cv, img, { ...recipe(), mode: 'gray' }, identity);
      const m = cv.matFromImageData(r.image), g = new cv.Mat();
      cv.cvtColor(m, g, cv.COLOR_RGBA2GRAY);
      cv.threshold(g, g, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
      const d = r.image.data;
      for (let i = 0; i < g.rows * g.cols; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g.data[i];
      m.delete(); g.delete();
      return r;
    },
  },
  { name: 'engine', desc: `DocEye engine ${ENGINE_VERSION}, automatic`, run: (cv, img) => processPage(cv, img, recipe(), DEFAULT_OPTIONS) },
  { name: 'engine-noresidual', desc: 'Engine without the shadow-edge residual pass', run: (cv, img) => processPage(cv, img, recipe(), { ...DEFAULT_OPTIONS, shadowResidual: false }) },
  { name: 'engine-nonoise', desc: 'Engine without noise-adaptive denoise/sharpen', run: (cv, img) => processPage(cv, img, recipe(), { ...DEFAULT_OPTIONS, adaptiveNoise: false }) },
  { name: 'engine-bw', desc: 'Engine, B&W mode', run: (cv, img) => processPage(cv, img, { ...recipe(), mode: 'bw' }, DEFAULT_OPTIONS) },
  { name: 'engine-oracle', desc: 'Engine with true corners (processing quality only)', run: (cv, img, truth) => processPage(cv, img, recipe(truth), DEFAULT_OPTIONS) },
];

interface Row extends Partial<PageMetrics> {
  capture: string; page: string; condition: string; variant: string;
  ocrErr?: number; cornerErr: number; aspectErr: number; detected: boolean; mode: string; ms: number; jpegKB: number;
}

const cv = await loadCV();
const want = arg('--variants')?.split(',');
const variants = VARIANTS.filter((v) => !want || want.includes(v.name));
const REAL = 'dataset/real';
const fileKey = (cap: string) => cap.replace(/[:.]/g, '_');
// Synthetic captures carry a .json with true corners. Real photos are named
// <page-id>__<anything>.jpg and have no true corners (corner error is skipped).
let captures = existsSync(SYN) ? (await readdir(SYN)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : [];
if (existsSync(REAL)) {
  captures.push(...(await readdir(REAL)).filter((f) => /^p\d\d-[a-z]+__.+\.(jpe?g|png)$/i.test(f)).map((f) => `real:${f}`).sort());
}
if (args.includes('--real-only')) captures = captures.filter((c) => c.startsWith('real:'));
if (args.includes('--synth-only')) captures = captures.filter((c) => !c.startsWith('real:'));
if (QUICK) captures = captures.filter((c) => /p0[135]-.*__(ideal|shadow|dim)$/.test(c));
const only = arg('--only');
if (only) captures = captures.filter((c) => (only.endsWith('__') ? c.startsWith(only) : c.includes(only)));
await mkdir(`${OUT}/img`, { recursive: true });

// OpenCV.js has a ~1 GB heap that fragments over long runs, so the full
// benchmark runs one child process per reference page and merges the rows.
const FROM = arg('--from');
if (FROM) {
  // Re-aggregate an earlier run without reprocessing.
  const prev = JSON.parse(await readFile(FROM, 'utf8'));
  await finish(prev.rows, prev.refCer);
  process.exit(0);
}
const CHILD = args.includes('--child');
const ROWS_OUT = arg('--rows-out');
if (!CHILD && !only) {
  // One child per synthetic page, and per real photo (full-size photos fill
  // the OpenCV.js heap after a handful).
  const pageIds = [...new Set(captures.map((c) => c.startsWith('real:') ? c.slice(5) : c.split('__')[0] + '__'))];
  const merged: { rows: Row[]; refCer: Record<string, number> } = { rows: [], refCer: {} };
  await mkdir(`${OUT}/shards`, { recursive: true });
  for (const pid of pageIds) {
    const rowsOut = `${OUT}/shards/${pid.replace(/[^\w.-]/g, '_')}.json`;
    const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1], ...args, '--child', '--only', pid, '--rows-out', rowsOut], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`benchmark child for ${pid} failed`);
    const part = JSON.parse(await readFile(rowsOut, 'utf8'));
    merged.rows.push(...part.rows);
    Object.assign(merged.refCer, part.refCer);
  }
  await finish(merged.rows, merged.refCer);
  process.exit(0);
}

const langPath = '.cache/tessdata';
if (!NO_OCR && !existsSync(`${langPath}/eng.traineddata`)) throw new Error(`Missing ${langPath}/eng.traineddata (see README)`);
const scheduler = Tesseract.createScheduler();
if (!NO_OCR) {
  const nWorkers = Math.max(1, Math.min(4, cpus().length - 1));
  for (let i = 0; i < nWorkers; i++) {
    scheduler.addWorker(await Tesseract.createWorker('eng', 1, { langPath, gzip: false, cachePath: langPath }));
  }
}
const ocr = (img: RGBAImage) => scheduler.addJob('recognize', encode(img, 'png')).then((r: any) => r.data.text as string);

const refs = new Map<string, { img: RGBAImage; text: string; meta: any; ocrCer?: Promise<number> }>();
const rows: Row[] = [];
const pending: Promise<void>[] = [];

for (const cap of captures) {
  const isReal = cap.startsWith('real:');
  const meta = isReal
    ? { page: cap.slice(5).split('__')[0], condition: 'real', quad: null }
    : JSON.parse(await readFile(`${SYN}/${cap}.json`, 'utf8'));
  if (!refs.has(meta.page)) {
    const img = await readImage(`${REF}/${meta.page}.png`);
    const text = await readFile(`${REF}/${meta.page}.txt`, 'utf8');
    const m = JSON.parse(await readFile(`${REF}/${meta.page}.json`, 'utf8'));
    refs.set(meta.page, { img, text, meta: m, ocrCer: NO_OCR ? undefined : ocr(img).then((t) => wordError(text, t)) });
  }
  const ref = refs.get(meta.page)!;
  const img = await readImage(isReal ? `${REAL}/${cap.slice(5)}` : `${SYN}/${cap}.jpg`);
  for (const v of variants) {
    if (isReal && v.name === 'engine-oracle') continue;
    const t0 = performance.now();
    const res = v.run(cv, img, meta.quad);
    const ms = Math.round(performance.now() - t0);
    const outAspect = res.image.width / res.image.height;
    const refAspect = ref.meta.widthMm / ref.meta.heightMm;
    const sized = res.image.width === ref.img.width && res.image.height === ref.img.height ? res.image : resizeTo(res.image, ref.img.width, ref.img.height);
    const aligned = register(cv, ref.img, sized);
    const jpeg = encode(res.image, 'jpeg', 88);
    const row: Row = {
      capture: cap, page: meta.page, condition: meta.condition, variant: v.name,
      cornerErr: meta.quad ? cornerError(res.quad, meta.quad) : NaN, aspectErr: (100 * Math.abs(outAspect - refAspect)) / refAspect,
      detected: res.info.detected, mode: res.mode, ms, jpegKB: Math.round(jpeg.length / 1024),
      ...compare(cv, ref.img, aligned),
    };
    rows.push(row);
    await writeImage(`${OUT}/img/${fileKey(cap)}__${v.name}.jpg`, resizeTo(aligned, Math.round(ref.img.width / 2), Math.round(ref.img.height / 2)), 'jpeg', 85);
    // 100% crop from the upper text area for detail inspection.
    await writeImage(`${OUT}/img/${fileKey(cap)}__${v.name}__crop.png`, crop(aligned, 0.08, 0.1, 700, 450));
    if (!NO_OCR) pending.push(ocr(aligned).then((t) => { row.ocrErr = wordError(ref.text, t); }));
    console.log(`${cap} ${v.name}: ${ms} ms, corner ${row.cornerErr.toFixed(2)}%, ssim ${row.ssim!.toFixed(3)}, paperStd ${row.paperStd!.toFixed(1)}`);
  }
  await writeImage(`${OUT}/img/${fileKey(cap)}__input.jpg`, resizeTo(img, 756, Math.round((756 * img.height) / img.width)), 'jpeg', 80);
  // Keep the OCR queue from growing without bound.
  if (pending.length > 12) await Promise.all(pending.splice(0, pending.length - 4));
}
await Promise.all(pending);
const refCer: Record<string, number> = {};
for (const [id, r] of refs) if (r.ocrCer) refCer[id] = await r.ocrCer;
await scheduler.terminate();
if (ROWS_OUT) {
  await writeFile(ROWS_OUT, JSON.stringify({ rows, refCer }));
  process.exit(0);
}
await finish(rows, refCer);

function crop(img: RGBAImage, fx: number, fy: number, w: number, h: number): RGBAImage {
  const x0 = Math.floor(img.width * fx), y0 = Math.floor(img.height * fy);
  w = Math.min(w, img.width - x0); h = Math.min(h, img.height - y0);
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) d.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
  return { width: w, height: h, data: d };
}

// ---- Aggregation ----
async function finish(rows: Row[], refCer: Record<string, number>) {
// OCR cannot read some pages even when clean (gridded tables): their OCR
// score is noise, so it is left out of every average.
const ocrBlind = new Set(Object.entries(refCer).filter(([, v]) => v > 0.5).map(([k]) => k));
rows = rows.map((r) => (ocrBlind.has(r.page) ? { ...r, ocrErr: undefined } : r));
const captures = [...new Set(rows.map((r) => r.capture))];
const KEYS = ['ocrErr', 'ssim', 'inkRecall', 'faintRecall', 'falseInk', 'paperStd', 'paperMean', 'deltaE', 'cornerErr', 'aspectErr', 'ms', 'jpegKB'] as const;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
function agg(filter: (r: Row) => boolean) {
  const out: Record<string, Record<string, number>> = {};
  for (const v of variants) {
    const rs = rows.filter((r) => r.variant === v.name && filter(r));
    out[v.name] = {};
    for (const k of KEYS) out[v.name][k] = mean(rs.map((r) => r[k] as number).filter((x) => x !== undefined && x !== null && Number.isFinite(x)));
  }
  return out;
}
const overall = agg(() => true);
const conditions = [...new Set(rows.map((r) => r.condition))];
const pages = [...new Set(rows.map((r) => r.page))];
const byCondition = Object.fromEntries(conditions.map((c) => [c, agg((r) => r.condition === c)]));
const byPage = Object.fromEntries(pages.map((p) => [p, agg((r) => r.page === p)]));
await writeFile(`${OUT}/results.json`, JSON.stringify({ engine: ENGINE_VERSION, date: new Date().toISOString(), quick: QUICK, refCer, overall, byCondition, byPage, rows }, null, 2));

const fmt = (k: string, v: number) => {
  if (!Number.isFinite(v)) return '–';
  if (k === 'ocrErr' || k === 'inkRecall' || k === 'faintRecall' || k === 'falseInk') return (100 * v).toFixed(k === 'falseInk' ? 2 : 1) + '%';
  if (k === 'ssim') return v.toFixed(3);
  if (k === 'cornerErr' || k === 'aspectErr') return v.toFixed(2) + '%';
  if (k === 'ms' || k === 'jpegKB') return String(Math.round(v));
  return v.toFixed(1);
};
const HEAD: Record<string, string> = {
  ocrErr: 'OCR word err ↓', ssim: 'SSIM ↑', inkRecall: 'Ink kept ↑', faintRecall: 'Faint ink kept ↑', falseInk: 'False ink ↓',
  paperStd: 'Paper std ↓', paperMean: 'Paper mean', deltaE: 'ΔE ↓', cornerErr: 'Corner err ↓', aspectErr: 'Aspect err ↓', ms: 'Time ms', jpegKB: 'JPEG KB',
};
function table(a: Record<string, Record<string, number>>, keys: readonly string[] = KEYS) {
  let s = `| Variant | ${keys.map((k) => HEAD[k]).join(' | ')} |\n|---|${keys.map(() => '---').join('|')}|\n`;
  for (const v of variants) s += `| ${v.name} | ${keys.map((k) => fmt(k, a[v.name][k])).join(' | ')} |\n`;
  return s;
}
let md = `# DocEye benchmark\n\nEngine ${ENGINE_VERSION}, ${rows.length / variants.length} captures${QUICK ? ' (quick subset)' : ''}, ${new Date().toISOString().slice(0, 10)}.\n\n`;
md += `OCR averages exclude pages OCR cannot read even when clean (${[...ocrBlind].join(', ') || 'none'}). `;
md += `OCR word error on the clean reference pages (the ceiling): ${Object.entries(refCer).map(([k, v]) => `${k} ${(100 * v).toFixed(1)}%`).join(', ') || 'not run'}.\n\n`;
md += `Variants:\n\n${variants.map((v) => `- **${v.name}**: ${v.desc}`).join('\n')}\n\n## Overall\n\n${table(overall)}\n`;
const short = ['ocrErr', 'ssim', 'faintRecall', 'falseInk', 'paperStd', 'cornerErr'] as const;
for (const c of conditions) md += `## Condition: ${c}\n\n${table(byCondition[c], short)}\n`;
for (const p of pages) md += `## Page: ${p}\n\n${table(byPage[p], short)}\n`;
await writeFile(`${OUT}/summary.md`, md);

let html = `<!doctype html><meta charset="utf-8"><title>DocEye benchmark</title><style>body{font:14px system-ui;margin:24px}img{border:1px solid #ccc;max-width:100%}td{vertical-align:top;padding:4px}h2{margin-top:40px}.m{font-size:12px;color:#555}</style><h1>DocEye benchmark, engine ${ENGINE_VERSION}</h1>`;
for (const cap of captures) {
  html += `<h2>${cap}</h2><table><tr><td><div>input</div><img src="img/${fileKey(cap)}__input.jpg" width="240"></td>`;
  for (const v of variants) {
    const r = rows.find((x) => x.capture === cap && x.variant === v.name);
    if (!r) { html += '<td></td>'; continue; }
    html += `<td><div>${v.name}</div><img src="img/${fileKey(cap)}__${v.name}.jpg" width="240"><div class="m">OCR ${fmt('ocrErr', r.ocrErr ?? NaN)} · SSIM ${fmt('ssim', r.ssim!)} · paper std ${fmt('paperStd', r.paperStd!)}</div></td>`;
  }
  html += `</tr><tr><td></td>${variants.map((v) => `<td><img src="img/${fileKey(cap)}__${v.name}__crop.png" width="240"></td>`).join('')}</tr></table>`;
}
await writeFile(`${OUT}/report.html`, html);
console.log('\n' + md.split('## Condition')[0]);
}
