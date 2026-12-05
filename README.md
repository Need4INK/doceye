# DocEye

A free, private document scanner that runs in the browser. Point. Scan. Get an excellent document.

No account, no cloud, no ads. Every image is processed on your device.

> Status: **stage 1 of 6**. The image-processing engine and its quality benchmark
> exist; the scanning app (camera, review, PDF export) comes next.
> Design and roadmap: see the project design doc.

## Why a benchmark first

Scan quality is the product. Every change to the engine is scored against
reference pages with known content before it ships:

- `dataset/print/doceye-test-pages.pdf` holds 7 test pages: clean text, small
  dense text, faded print, a table with hairlines, a colour page with stamp and
  signature, an embedded photo, and a receipt.
- Because the pages are generated, the original image is an exact reference for
  text (OCR error), detail, background and colour. No flatbed scanner needed.
- `harness/synth.ts` places each page in 3D in front of a simulated iPhone 12
  camera under 6 conditions (ideal, steep angle, uneven warm light, hard shadow,
  white desk, dim light).
- Real photos of the printed pages go in `dataset/real/` (see its README).

## Engine pipeline (`src/engine`)

1. **Page detection**: multi-pass edge and brightness contours on a 640 px
   preview, then each side refined to sub-pixel accuracy by fitting a line to
   the strongest edge at 2000 px.
2. **True proportions**: the page's real aspect ratio is recovered from the
   perspective geometry (Zhang & He), then snapped to A4, Letter, A5 or Legal
   within 3%. Other sizes (receipts) keep their measured shape.
3. **Rectification** at 300 DPI (A4 = 2480 x 3508 px) with bicubic resampling.
4. **Illumination flattening**: the paper's appearance is estimated per block
   (bright-end statistics, rejecting photos, colour fills and off-page areas),
   filled across non-paper areas, and divided out. This removes shading, soft
   shadows and colour casts while keeping inks and photos intact. Two passes:
   coarse, then fine.
5. **Mode**: colour or greyscale chosen automatically; B&W on request
   (Sauvola local threshold).
6. **Enhancement**: luminance-only unsharp mask, chroma-only denoise, and a tone
   curve that whitens paper and darkens faint strokes without clipping them.

Every page is `original + recipe -> output`, so improved engines can re-render
old scans.

## Commands

```sh
npm ci
npm test                 # unit tests
npm run gen:pages        # reference pages + printable PDF
npm run gen:synth        # 42 synthetic captures (about 3 min)
npm run bench            # all variants, all captures, with OCR (about 30 min)
npm run bench:quick      # small subset used in CI
```

OCR scoring needs the Tesseract English model:

```sh
mkdir -p .cache/tessdata
curl -sSL -o .cache/tessdata/eng.traineddata \
  https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/main/eng.traineddata
```

Results go to `bench-out/`: `summary.md` (tables), `report.html` (side-by-side
images and 100% crops) and `results.json`. The latest full results are kept in
[`bench/RESULTS.md`](bench/RESULTS.md).

## License

MIT
