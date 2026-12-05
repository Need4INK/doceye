// Writes reference pages (PNG + ground-truth text) and one printable PDF.
import { mkdir, writeFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { allPages } from './pages';
import { encode } from './io';

const REF = 'dataset/reference';
const PRINT = 'dataset/print';

const pages = allPages();
await mkdir(REF, { recursive: true });
await mkdir(PRINT, { recursive: true });
const pdf = await PDFDocument.create();
pdf.setTitle('DocEye test pages');
for (const p of pages) {
  const png = encode(p.image, 'png');
  await writeFile(`${REF}/${p.id}.png`, png);
  await writeFile(`${REF}/${p.id}.txt`, p.text + '\n');
  await writeFile(`${REF}/${p.id}.json`, JSON.stringify({ id: p.id, title: p.title, widthMm: p.widthMm, heightMm: p.heightMm }, null, 2) + '\n');
  const img = await pdf.embedPng(png);
  const w = (p.widthMm / 25.4) * 72, h = (p.heightMm / 25.4) * 72;
  pdf.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
  console.log(`${p.id}: ${p.image.width}x${p.image.height}`);
}
await writeFile(`${PRINT}/doceye-test-pages.pdf`, await pdf.save());
console.log(`wrote ${pages.length} pages`);
