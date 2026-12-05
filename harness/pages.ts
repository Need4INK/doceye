// Deterministic reference pages with known text. Printed and photographed,
// they give an exact ground truth for text, geometry and colour.
import { createCanvas, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import type { RGBAImage } from '../src/engine/types';

export interface RefPage {
  id: string;
  title: string;
  widthMm: number;
  heightMm: number;
  image: RGBAImage;
  /** Text expected from OCR, in reading order (whitespace is normalised when scoring). */
  text: string;
}

const DPI = 300;
const mm = (v: number) => Math.round((v / 25.4) * DPI);
const pt = (v: number) => (v / 72) * DPI;

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = (
  'the of and to in is that for it as was with be by on not he this are or his from at which but have an they you were ' +
  'her she there been one all would their we him has when who will more no if out so said what up its about into than them ' +
  'can only other new some could time these two may then do first any my now such like our over man me even most made after ' +
  'also did many before must through back years where much your way well down should because each just those people how too ' +
  'little state good very make world still own see men work long get here between both life being under never day same another ' +
  'know while last might us great old year off come since against go came right used take three invoice payment account ' +
  'contract agreement total amount balance customer service address number date signature company report section page ' +
  'document receipt order delivery quantity price tax subtotal reference office manager department policy schedule'
).split(' ');

function words(r: () => number, n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    let w = WORDS[Math.floor(r() * WORDS.length)];
    if (r() < 0.06) w = w[0].toUpperCase() + w.slice(1);
    if (r() < 0.04) w = String(Math.floor(r() * 9000 + 100));
    if (r() < 0.07) w += r() < 0.6 ? ',' : '.';
    out.push(w);
  }
  return out;
}

/** Word-wraps text into lines fitting maxWidth; returns lines and draws them. */
function paragraph(g: SKRSContext2D, ws: string[], x: number, y: number, maxW: number, lineH: number): { lines: string[]; y: number } {
  const lines: string[] = [];
  let cur = '';
  for (const w of ws) {
    const next = cur ? cur + ' ' + w : w;
    if (g.measureText(next).width > maxW && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  for (const l of lines) { g.fillText(l, x, y); y += lineH; }
  return { lines, y };
}

function canvas(wMm: number, hMm: number) {
  const c = createCanvas(mm(wMm), mm(hMm));
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.textBaseline = 'alphabetic';
  return { c, g };
}

function finish(id: string, title: string, wMm: number, hMm: number, c: Canvas, text: string[]): RefPage {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  return {
    id, title, widthMm: wMm, heightMm: hMm, text: text.join('\n'),
    image: { width: d.width, height: d.height, data: new Uint8ClampedArray(d.data.buffer, d.data.byteOffset, d.data.length) },
  };
}

function textPage(id: string, title: string, seed: number, font: string, sizePt: number, color: string, cols = 1): RefPage {
  const { c, g } = canvas(210, 297);
  const r = rng(seed);
  const text: string[] = [];
  const margin = mm(20);
  g.fillStyle = '#000';
  g.font = `bold ${pt(16)}px DejaVu Sans`;
  g.fillText(title, margin, margin + pt(16));
  text.push(title);
  g.font = `${pt(sizePt)}px ${font}`;
  g.fillStyle = color;
  const lineH = pt(sizePt) * 1.35;
  const gap = mm(8);
  const colW = (c.width - 2 * margin - (cols - 1) * gap) / cols;
  const top = margin + pt(16) + mm(10);
  const bottom = c.height - margin;
  for (let col = 0; col < cols; col++) {
    let y = top;
    const x = margin + col * (colW + gap);
    while (y < bottom - lineH * 6) {
      const p = paragraph(g, words(r, 40 + Math.floor(r() * 40)), x, y, colW, lineH);
      text.push(...p.lines);
      y = p.y + lineH * 0.6;
    }
  }
  return finish(id, title, 210, 297, c, text);
}

function fadedPage(): RefPage {
  const { c, g } = canvas(210, 297);
  const r = rng(303);
  const text: string[] = [];
  const margin = mm(20);
  const shades = ['#555555', '#808080', '#a0a0a0', '#b8b8b8'];
  g.fillStyle = '#000';
  g.font = `bold ${pt(16)}px DejaVu Sans`;
  g.fillText('Faded print test', margin, margin + pt(16));
  text.push('Faded print test');
  let y = margin + pt(16) + mm(10);
  const lineH = pt(10) * 1.4;
  for (const s of shades) {
    g.fillStyle = s;
    for (const size of [10, 8]) {
      g.font = `${pt(size)}px DejaVu Serif`;
      const p = paragraph(g, words(r, 70), margin, y, c.width - 2 * margin, pt(size) * 1.4);
      text.push(...p.lines);
      y = p.y + lineH;
    }
  }
  // Hairlines of decreasing darkness: fine-detail preservation.
  for (let i = 0; i < 4; i++) {
    g.strokeStyle = shades[i];
    g.lineWidth = 1 + (i % 2);
    g.beginPath(); g.moveTo(margin, y + i * mm(4)); g.lineTo(c.width - margin, y + i * mm(4)); g.stroke();
  }
  return finish('p03-faded', 'Faded print test', 210, 297, c, text);
}

function tablePage(): RefPage {
  const { c, g } = canvas(210, 297);
  const r = rng(404);
  const text: string[] = [];
  const margin = mm(18);
  g.fillStyle = '#000';
  g.font = `bold ${pt(16)}px DejaVu Sans`;
  g.fillText('Table and fine lines', margin, margin + pt(16));
  text.push('Table and fine lines');
  const cols = 6, rows = 40;
  const top = margin + pt(16) + mm(10);
  const cw = (c.width - 2 * margin) / cols;
  const rh = mm(5.5);
  g.font = `${pt(8)}px DejaVu Sans`;
  for (let i = 0; i < rows; i++) {
    const cells: string[] = [];
    for (let j = 0; j < cols; j++) {
      const v = j === 0 ? words(r, 1)[0].replace(/[.,]/g, '') : (r() * 10000).toFixed(2);
      cells.push(v);
      g.fillStyle = '#000';
      g.fillText(v, margin + j * cw + mm(1.5), top + i * rh + rh * 0.7);
    }
    text.push(cells.join(' '));
  }
  g.strokeStyle = '#000';
  g.lineWidth = 1; // 1 px at 300 DPI = 0.085 mm hairline
  for (let i = 0; i <= rows; i++) { g.beginPath(); g.moveTo(margin, top + i * rh); g.lineTo(c.width - margin, top + i * rh); g.stroke(); }
  for (let j = 0; j <= cols; j++) { g.beginPath(); g.moveTo(margin + j * cw, top); g.lineTo(margin + j * cw, top + rows * rh); g.stroke(); }
  return finish('p04-table', 'Table and fine lines', 210, 297, c, text);
}

function colorPage(): RefPage {
  const { c, g } = canvas(210, 297);
  const r = rng(505);
  const text: string[] = [];
  const margin = mm(20);
  const W = c.width - 2 * margin;
  g.fillStyle = '#1a4fa0';
  g.font = `bold ${pt(18)}px DejaVu Sans`;
  g.fillText('Colour document test', margin, margin + pt(18));
  text.push('Colour document test');
  let y = margin + pt(18) + mm(10);
  g.font = `${pt(10)}px DejaVu Sans`;
  for (let k = 0; k < 4; k++) {
    // Yellow highlight band behind part of a paragraph.
    if (k === 1) { g.fillStyle = '#fff176'; g.fillRect(margin - mm(1), y - pt(10), W * 0.8, pt(10) * 1.4 * 3); }
    g.fillStyle = k === 2 ? '#b00020' : '#111111';
    const p = paragraph(g, words(r, 60), margin, y, W, pt(10) * 1.4);
    text.push(...p.lines);
    y = p.y + mm(6);
  }
  // Red stamp.
  const cx = c.width - margin - mm(30), cy = y + mm(35);
  g.strokeStyle = '#c62828'; g.fillStyle = '#c62828';
  g.lineWidth = mm(0.8);
  g.beginPath(); g.arc(cx, cy, mm(25), 0, Math.PI * 2); g.stroke();
  g.lineWidth = mm(0.4);
  g.beginPath(); g.arc(cx, cy, mm(20), 0, Math.PI * 2); g.stroke();
  g.font = `bold ${pt(12)}px DejaVu Sans`;
  g.textAlign = 'center';
  g.fillText('APPROVED', cx, cy + pt(4));
  g.textAlign = 'left';
  // Blue ballpoint-like signature strokes.
  g.strokeStyle = '#1e3a8a'; g.lineWidth = mm(0.35); g.lineCap = 'round';
  const sx = margin + mm(5), sy = cy + mm(10);
  g.beginPath(); g.moveTo(sx, sy);
  for (let i = 0; i < 14; i++) {
    g.bezierCurveTo(sx + mm(5 * i + 2), sy - mm(8 + r() * 6), sx + mm(5 * i + 4), sy + mm(4 + r() * 4), sx + mm(5 * i + 5), sy - mm(r() * 3));
  }
  g.stroke();
  g.fillStyle = '#111';
  g.font = `${pt(9)}px DejaVu Sans`;
  g.fillText('Signature', sx, sy + mm(14));
  text.push('Signature');
  // Colour swatches for colour fidelity.
  const sw = ['#d32f2f', '#388e3c', '#1976d2', '#fbc02d', '#7b1fa2', '#f57c00'];
  sw.forEach((s, i) => { g.fillStyle = s; g.fillRect(margin + i * mm(25), c.height - margin - mm(20), mm(20), mm(15)); });
  return finish('p05-color', 'Colour document test', 210, 297, c, text);
}

function photoPage(): RefPage {
  const { c, g } = canvas(210, 297);
  const r = rng(606);
  const text: string[] = [];
  const margin = mm(20);
  const W = c.width - 2 * margin;
  g.fillStyle = '#000';
  g.font = `bold ${pt(16)}px DejaVu Sans`;
  g.fillText('Embedded photograph test', margin, margin + pt(16));
  text.push('Embedded photograph test');
  // Synthetic "photo": sky gradient, hills, sun, fine texture; includes dark and mid tones.
  const px = margin, py = margin + mm(15), pw = W, ph = mm(100);
  const grad = g.createLinearGradient(0, py, 0, py + ph);
  grad.addColorStop(0, '#5b8fd6'); grad.addColorStop(0.6, '#cfe3f7'); grad.addColorStop(1, '#2f5d2a');
  g.fillStyle = grad; g.fillRect(px, py, pw, ph);
  g.fillStyle = '#f6d55c'; g.beginPath(); g.arc(px + pw * 0.75, py + ph * 0.3, mm(10), 0, Math.PI * 2); g.fill();
  g.fillStyle = '#3e6b35';
  g.beginPath(); g.moveTo(px, py + ph);
  for (let i = 0; i <= 20; i++) g.lineTo(px + (pw * i) / 20, py + ph * (0.65 + 0.12 * Math.sin(i * 0.9) + 0.05 * r()));
  g.lineTo(px + pw, py + ph); g.fill();
  g.fillStyle = '#20301c';
  g.fillRect(px + pw * 0.1, py + ph * 0.55, mm(6), mm(30));
  g.font = `${pt(9)}px DejaVu Sans`;
  g.fillStyle = '#333';
  g.fillText('Figure 1. Landscape with sun', px, py + ph + mm(6));
  text.push('Figure 1. Landscape with sun');
  g.fillStyle = '#000';
  g.font = `${pt(10)}px DejaVu Serif`;
  let y = py + ph + mm(16);
  while (y < c.height - margin - mm(20)) {
    const p = paragraph(g, words(r, 60), margin, y, W, pt(10) * 1.4);
    text.push(...p.lines);
    y = p.y + mm(5);
  }
  return finish('p06-photo', 'Embedded photograph test', 210, 297, c, text);
}

function receiptPage(): RefPage {
  const wMm = 80, hMm = 200;
  const { c, g } = canvas(wMm, hMm);
  const r = rng(707);
  const text: string[] = [];
  const margin = mm(5);
  g.fillStyle = '#222';
  g.font = `bold ${pt(11)}px DejaVu Sans Mono`;
  let y = margin + pt(11);
  for (const l of ['CORNER STORE', 'Main Street 12']) { g.fillText(l, margin, y); text.push(l); y += pt(11) * 1.4; }
  g.font = `${pt(8)}px DejaVu Sans Mono`;
  y += mm(3);
  let total = 0;
  for (let i = 0; i < 22; i++) {
    const name = words(r, 1)[0].replace(/[.,]/g, '').toUpperCase().slice(0, 14);
    const price = Math.floor(r() * 5000) / 100;
    total += price;
    const line = `${name.padEnd(16, ' ')}${price.toFixed(2).padStart(8, ' ')}`;
    g.fillText(line, margin, y); text.push(line.replace(/\s+/g, ' ')); y += pt(8) * 1.45;
  }
  y += mm(2);
  g.font = `bold ${pt(9)}px DejaVu Sans Mono`;
  const tl = `TOTAL ${total.toFixed(2).padStart(17, ' ')}`;
  g.fillText(tl, margin, y); text.push(tl.replace(/\s+/g, ' '));
  return finish('p07-receipt', 'Receipt', wMm, hMm, c, text);
}

export function allPages(): RefPage[] {
  return [
    textPage('p01-clean', 'Clean printed text', 101, 'DejaVu Sans', 11, '#000000'),
    textPage('p02-dense', 'Small dense text', 202, 'DejaVu Serif', 7, '#000000', 2),
    fadedPage(),
    tablePage(),
    colorPage(),
    photoPage(),
    receiptPage(),
  ];
}
