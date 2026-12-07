# Real-photo benchmark

42 iPhone 12 photos of the 7 printed test pages (6 each), taken by hand on an office desk and an office chair under office light. Shared at 2016×1512, so output is about 150 DPI (the app captures at full 12 MP). Reference: the generated page. Photos are not in the repo.

Engine 0.4.0. `raw` = detect + perspective only; `otsu` = global threshold. Run: `npx tsx harness/run.ts --real-only --variants raw,otsu,engine`.

## Overall

| Variant | OCR word err ↓ | SSIM ↑ | Ink kept ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Paper mean | ΔE ↓ | Corner err ↓ | Aspect err ↓ | Time ms | JPEG KB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| raw | 10.4% | 0.677 | 57.4% | 98.6% | 38.88% | 23.6 | 198.8 | 33.4 | – | 2.72% | 575 | 395 |
| otsu | 11.3% | 0.692 | 63.6% | 65.1% | 5.14% | 32.2 | 243.7 | 74.0 | – | 2.72% | 621 | 389 |
| engine | 8.0% | 0.759 | 59.5% | 63.7% | 2.79% | 16.8 | 250.8 | 32.1 | – | 2.72% | 876 | 327 |

## Engine per page

| Page | SSIM raw → engine | Paper std raw → engine | False ink raw → engine |
|---|---|---|---|
| p01-clean | 0.708 → 0.756 | 21.2 → 15.9 | 25.6% → 2.2% |
| p02-dense | 0.437 → 0.511 | 37.2 → 36.9 | 29.2% → 8.2% |
| p03-faded | 0.580 → 0.753 | 31.4 → 16.5 | 67.5% → 2.8% |
| p04-table | 0.655 → 0.697 | 17.4 → 13.4 | 34.3% → 1.9% |
| p05-color | 0.796 → 0.854 | 19.7 → 13.5 | 41.5% → 1.6% |
| p06-photo | 0.748 → 0.796 | 23.4 → 14.5 | 27.3% → 2.5% |
| p07-receipt | 0.813 → 0.942 | 15.3 → 6.6 | 46.7% → 0.3% |

## Known misses

- img4445: curled page on a chair with a highlighted band; the top edge is taken at the highlight (page top cut).
- img4422: page runs off the frame; bottom cut at a text line.
- Bent pages (4419, 4420, 4427, 4432, 4433) do not snap to A4 (aspect 5–9% off); no page-curl correction yet.
