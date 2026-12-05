# DocEye benchmark

Engine 0.2.0, 42 captures, 2026-12-05.

OCR word error on the clean reference pages (the ceiling): p01-clean 0.0%, p02-dense 0.0%, p03-faded 0.0%, p04-table 96.8%, p05-color 10.2%, p06-photo 0.0%, p07-receipt 0.0%.

Variants:

- **raw**: Detect + perspective only (a cropped photo)
- **otsu**: Detect + perspective + global Otsu B&W (classic scanner filter)
- **engine**: DocEye engine 0.2.0, automatic
- **engine-coarse**: Engine without the fine flattening pass
- **engine-nonoise**: Engine without noise-adaptive denoise/sharpen
- **engine-bw**: Engine, B&W mode
- **engine-oracle**: Engine with true corners (processing quality only)

## Overall

| Variant | OCR word err ↓ | SSIM ↑ | Ink kept ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Paper mean | ΔE ↓ | Corner err ↓ | Aspect err ↓ | Time ms | JPEG KB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| raw | 20.6% | 0.790 | 98.9% | 100.0% | 55.47% | 16.3 | 173.3 | 28.1 | 0.04% | 0.02% | 1139 | 1383 |
| otsu | 19.9% | 0.809 | 96.8% | 82.0% | 7.43% | 34.6 | 236.1 | 66.5 | 0.04% | 0.02% | 1814 | 1147 |
| engine | 9.8% | 0.971 | 98.0% | 90.7% | 0.09% | 2.6 | 254.8 | 18.3 | 0.04% | 0.02% | 2809 | 769 |
| engine-coarse | 10.6% | 0.969 | 97.6% | 91.5% | 0.26% | 3.3 | 254.7 | 15.8 | 0.04% | 0.02% | 2431 | 784 |
| engine-nonoise | 11.6% | 0.927 | 98.2% | 91.0% | 0.17% | 3.7 | 253.7 | 17.3 | 0.04% | 0.02% | 1769 | 1172 |
| engine-bw | 13.9% | 0.927 | 85.2% | 74.8% | 0.12% | 5.4 | 254.8 | 55.9 | 0.04% | 0.02% | 2418 | 961 |
| engine-oracle | 9.9% | 0.971 | 98.4% | 90.9% | 0.15% | 3.2 | 254.8 | 18.1 | 0.00% | 0.02% | 2524 | 778 |

## Condition: angle

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 13.0% | 0.881 | 100.0% | 53.88% | 6.2 | 0.04% |
| otsu | 9.8% | 0.910 | 86.4% | 0.07% | 2.7 | 0.04% |
| engine | 12.2% | 0.965 | 89.4% | 0.03% | 1.8 | 0.04% |
| engine-coarse | 12.3% | 0.965 | 90.9% | 0.03% | 1.7 | 0.04% |
| engine-nonoise | 12.2% | 0.965 | 89.4% | 0.03% | 1.8 | 0.04% |
| engine-bw | 14.1% | 0.921 | 74.4% | 0.15% | 5.1 | 0.04% |
| engine-oracle | 11.4% | 0.963 | 89.5% | 0.07% | 2.3 | 0.00% |

## Condition: dim

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 22.1% | 0.463 | 100.0% | 100.00% | 7.6 | 0.04% |
| otsu | 23.2% | 0.745 | 86.9% | 3.67% | 22.6 | 0.04% |
| engine | 8.5% | 0.940 | 91.7% | 0.10% | 3.5 | 0.04% |
| engine-coarse | 11.3% | 0.936 | 93.8% | 0.10% | 3.6 | 0.04% |
| engine-nonoise | 13.1% | 0.675 | 93.5% | 0.62% | 10.6 | 0.04% |
| engine-bw | 13.9% | 0.912 | 66.6% | 0.15% | 7.0 | 0.04% |
| engine-oracle | 8.7% | 0.939 | 91.9% | 0.20% | 4.3 | 0.00% |

## Condition: ideal

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 16.3% | 0.943 | 100.0% | 9.07% | 6.6 | 0.04% |
| otsu | 13.7% | 0.942 | 81.0% | 0.04% | 2.4 | 0.04% |
| engine | 15.2% | 0.986 | 90.9% | 0.03% | 1.9 | 0.04% |
| engine-coarse | 15.2% | 0.987 | 92.3% | 0.03% | 1.7 | 0.04% |
| engine-nonoise | 15.2% | 0.986 | 90.9% | 0.03% | 1.9 | 0.04% |
| engine-bw | 13.1% | 0.932 | 77.3% | 0.13% | 6.3 | 0.04% |
| engine-oracle | 15.3% | 0.985 | 91.1% | 0.11% | 2.8 | 0.00% |

## Condition: lowcontrast

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 15.0% | 0.923 | 100.0% | 27.30% | 7.5 | 0.05% |
| otsu | 11.0% | 0.934 | 87.4% | 0.00% | 0.2 | 0.05% |
| engine | 11.1% | 0.985 | 91.1% | 0.00% | 0.3 | 0.05% |
| engine-coarse | 9.4% | 0.985 | 92.5% | 0.00% | 0.3 | 0.05% |
| engine-nonoise | 11.1% | 0.985 | 91.1% | 0.00% | 0.3 | 0.05% |
| engine-bw | 13.9% | 0.936 | 77.0% | 0.00% | 0.3 | 0.05% |
| engine-oracle | 11.5% | 0.987 | 90.9% | 0.00% | 0.6 | 0.00% |

## Condition: shadow

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 43.0% | 0.768 | 100.0% | 42.73% | 47.9 | 0.04% |
| otsu | 41.3% | 0.626 | 70.3% | 24.95% | 110.2 | 0.04% |
| engine | 3.0% | 0.972 | 90.3% | 0.29% | 5.6 | 0.04% |
| engine-coarse | 6.1% | 0.958 | 87.4% | 1.34% | 10.4 | 0.04% |
| engine-nonoise | 10.9% | 0.972 | 90.3% | 0.29% | 5.6 | 0.04% |
| engine-bw | 14.0% | 0.931 | 76.6% | 0.13% | 6.7 | 0.04% |
| engine-oracle | 3.0% | 0.971 | 91.1% | 0.37% | 6.0 | 0.00% |

## Condition: uneven

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 14.1% | 0.761 | 100.0% | 99.86% | 22.1 | 0.04% |
| otsu | 20.6% | 0.698 | 79.8% | 15.85% | 69.8 | 0.04% |
| engine | 8.7% | 0.981 | 90.5% | 0.06% | 2.3 | 0.04% |
| engine-coarse | 9.5% | 0.981 | 92.1% | 0.05% | 2.1 | 0.04% |
| engine-nonoise | 7.3% | 0.978 | 90.5% | 0.06% | 2.2 | 0.04% |
| engine-bw | 14.4% | 0.929 | 76.9% | 0.14% | 6.9 | 0.04% |
| engine-oracle | 9.2% | 0.980 | 90.8% | 0.14% | 3.3 | 0.00% |

## Page: p01-clean

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 3.4% | 0.805 | 100.0% | 44.71% | 15.2 | 0.04% |
| otsu | 3.5% | 0.922 | 89.3% | 4.32% | 20.8 | 0.04% |
| engine | 0.0% | 0.985 | 100.0% | 0.05% | 2.0 | 0.04% |
| engine-coarse | 0.1% | 0.984 | 100.0% | 0.19% | 2.6 | 0.04% |
| engine-nonoise | 0.0% | 0.948 | 100.0% | 0.08% | 3.1 | 0.04% |
| engine-bw | 0.0% | 0.953 | 99.3% | 0.06% | 4.1 | 0.04% |
| engine-oracle | 0.0% | 0.983 | 99.9% | 0.13% | 3.1 | 0.00% |

## Page: p02-dense

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 4.8% | 0.738 | 100.0% | 56.98% | 17.5 | 0.04% |
| otsu | 4.8% | 0.788 | 86.3% | 8.36% | 39.4 | 0.04% |
| engine | 0.3% | 0.966 | 99.6% | 0.07% | 2.3 | 0.04% |
| engine-coarse | 0.3% | 0.964 | 99.7% | 0.24% | 3.1 | 0.04% |
| engine-nonoise | 0.6% | 0.926 | 99.6% | 0.19% | 3.7 | 0.04% |
| engine-bw | 0.6% | 0.916 | 97.1% | 0.07% | 4.5 | 0.04% |
| engine-oracle | 0.4% | 0.965 | 99.5% | 0.17% | 3.6 | 0.00% |

## Page: p03-faded

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 22.4% | 0.749 | 100.0% | 79.50% | 19.6 | 0.04% |
| otsu | 26.6% | 0.651 | 83.0% | 14.35% | 58.7 | 0.04% |
| engine | 1.6% | 0.973 | 94.5% | 0.14% | 2.6 | 0.04% |
| engine-coarse | 1.8% | 0.961 | 91.5% | 0.30% | 3.9 | 0.04% |
| engine-nonoise | 2.5% | 0.908 | 94.7% | 0.36% | 4.3 | 0.04% |
| engine-bw | 9.7% | 0.910 | 76.9% | 0.05% | 3.2 | 0.04% |
| engine-oracle | 1.2% | 0.972 | 95.8% | 0.20% | 3.6 | 0.00% |

## Page: p04-table

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 80.4% | 0.753 | 100.0% | 54.47% | 16.5 | 0.04% |
| otsu | 82.3% | 0.789 | 86.7% | 9.35% | 40.5 | 0.04% |
| engine | 55.4% | 0.957 | 99.1% | 0.05% | 2.0 | 0.04% |
| engine-coarse | 57.8% | 0.956 | 99.1% | 0.22% | 2.8 | 0.04% |
| engine-nonoise | 67.4% | 0.917 | 98.9% | 0.11% | 3.2 | 0.04% |
| engine-bw | 86.4% | 0.899 | 94.9% | 0.06% | 4.0 | 0.04% |
| engine-oracle | 55.6% | 0.958 | 99.1% | 0.14% | 3.3 | 0.00% |

## Page: p05-color

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 15.9% | 0.811 | 100.0% | 55.78% | 15.9 | 0.04% |
| otsu | 10.7% | 0.848 | 74.2% | 7.80% | 37.6 | 0.04% |
| engine | 10.7% | 0.987 | 100.0% | 0.05% | 2.0 | 0.04% |
| engine-coarse | 10.9% | 0.986 | 100.0% | 0.23% | 2.8 | 0.04% |
| engine-nonoise | 10.7% | 0.930 | 100.0% | 0.18% | 3.4 | 0.04% |
| engine-bw | 0.2% | 0.955 | 50.9% | 0.06% | 4.4 | 0.04% |
| engine-oracle | 11.1% | 0.983 | 100.0% | 0.14% | 3.2 | 0.00% |

## Page: p06-photo

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 1.7% | 0.818 | 100.0% | 48.38% | 15.4 | 0.04% |
| otsu | 1.6% | 0.721 | 56.1% | 3.84% | 25.8 | 0.04% |
| engine | 0.6% | 0.943 | 41.6% | 0.15% | 4.5 | 0.04% |
| engine-coarse | 1.3% | 0.946 | 52.6% | 0.24% | 4.4 | 0.04% |
| engine-nonoise | 0.2% | 0.894 | 43.8% | 0.18% | 5.4 | 0.04% |
| engine-bw | 0.0% | 0.869 | 6.3% | 0.46% | 15.2 | 0.04% |
| engine-oracle | 0.7% | 0.946 | 41.9% | 0.16% | 3.4 | 0.00% |

## Page: p07-receipt

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 15.5% | 0.854 | 100.0% | 48.49% | 14.2 | 0.05% |
| otsu | 10.0% | 0.944 | 98.1% | 4.02% | 19.7 | 0.05% |
| engine | 0.0% | 0.989 | 99.8% | 0.10% | 2.5 | 0.05% |
| engine-coarse | 2.2% | 0.985 | 97.6% | 0.39% | 3.7 | 0.05% |
| engine-nonoise | 0.0% | 0.964 | 99.8% | 0.10% | 3.1 | 0.05% |
| engine-bw | 0.3% | 0.985 | 98.3% | 0.05% | 2.3 | 0.05% |
| engine-oracle | 0.0% | 0.989 | 100.0% | 0.07% | 2.3 | 0.00% |


## Notes

- The OCR ceiling for `p04-table` is ~97% word error even on the clean
  reference: Tesseract cannot read the gridded table, so that page's OCR column
  carries no signal. Its SSIM and ink metrics still apply.
- Synthetic captures only. Real iPhone 12 photos of the printed pages will be
  added to `dataset/real/` and scored the same way.
