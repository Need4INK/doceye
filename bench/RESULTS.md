# DocEye benchmark

Engine 0.3.0, 56 captures, 2026-12-06.

OCR averages exclude pages OCR cannot read even when clean (p04-table). OCR word error on the clean reference pages (the ceiling): p01-clean 0.0%, p02-dense 0.0%, p03-faded 0.0%, p04-table 96.8%, p05-color 10.2%, p06-photo 0.0%, p07-receipt 0.0%.

Variants:

- **raw**: Detect + perspective only (a cropped photo)
- **otsu**: Detect + perspective + global Otsu B&W (classic scanner filter)
- **engine**: DocEye engine 0.3.0, automatic
- **engine-noresidual**: Engine without the shadow-edge residual pass
- **engine-nonoise**: Engine without noise-adaptive denoise/sharpen
- **engine-bw**: Engine, B&W mode
- **engine-oracle**: Engine with true corners (processing quality only)

## Overall

| Variant | OCR word err ↓ | SSIM ↑ | Ink kept ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Paper mean | ΔE ↓ | Corner err ↓ | Aspect err ↓ | Time ms | JPEG KB |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| raw | 8.7% | 0.819 | 99.1% | 100.0% | 49.58% | 14.5 | 180.7 | 25.5 | 0.04% | 0.02% | 1150 | 1377 |
| otsu | 7.3% | 0.835 | 96.8% | 82.2% | 5.65% | 28.4 | 240.7 | 66.0 | 0.04% | 0.02% | 1823 | 1110 |
| engine | 2.1% | 0.973 | 98.0% | 90.2% | 0.17% | 2.7 | 254.8 | 18.1 | 0.04% | 0.02% | 3055 | 763 |
| engine-noresidual | 2.1% | 0.972 | 98.0% | 90.2% | 0.20% | 3.1 | 254.7 | 18.1 | 0.04% | 0.02% | 2653 | 766 |
| engine-nonoise | 2.2% | 0.939 | 98.2% | 90.5% | 0.23% | 3.6 | 254.0 | 17.3 | 0.04% | 0.02% | 2184 | 1065 |
| engine-bw | 1.7% | 0.927 | 85.4% | 75.1% | 0.12% | 5.6 | 254.8 | 55.9 | 0.04% | 0.02% | 2624 | 971 |
| engine-oracle | 2.2% | 0.973 | 98.6% | 90.8% | 0.23% | 3.4 | 254.8 | 18.0 | 0.00% | 0.02% | 2764 | 772 |

## Condition: angle

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 2.6% | 0.881 | 100.0% | 53.88% | 6.2 | 0.04% |
| otsu | 1.3% | 0.910 | 86.3% | 0.07% | 2.7 | 0.04% |
| engine | 3.0% | 0.964 | 89.4% | 0.03% | 1.8 | 0.04% |
| engine-noresidual | 2.9% | 0.964 | 89.4% | 0.03% | 1.8 | 0.04% |
| engine-nonoise | 3.0% | 0.964 | 89.4% | 0.03% | 1.8 | 0.04% |
| engine-bw | 3.2% | 0.920 | 74.4% | 0.15% | 5.1 | 0.04% |
| engine-oracle | 2.4% | 0.963 | 89.5% | 0.07% | 2.3 | 0.00% |

## Condition: clutter

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 2.6% | 0.907 | 100.0% | 30.98% | 7.3 | 0.05% |
| otsu | 0.2% | 0.928 | 87.4% | 0.03% | 2.8 | 0.05% |
| engine | 1.8% | 0.978 | 90.5% | 0.03% | 1.5 | 0.05% |
| engine-noresidual | 1.8% | 0.978 | 90.6% | 0.03% | 1.5 | 0.05% |
| engine-nonoise | 1.8% | 0.978 | 90.5% | 0.03% | 1.5 | 0.05% |
| engine-bw | 1.1% | 0.931 | 76.5% | 0.08% | 4.8 | 0.05% |
| engine-oracle | 1.8% | 0.979 | 90.8% | 0.09% | 2.7 | 0.00% |

## Condition: dim

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 15.8% | 0.463 | 100.0% | 100.00% | 7.6 | 0.04% |
| otsu | 15.6% | 0.746 | 87.0% | 3.67% | 22.6 | 0.04% |
| engine | 2.7% | 0.940 | 91.7% | 0.10% | 3.5 | 0.04% |
| engine-noresidual | 2.5% | 0.940 | 91.7% | 0.10% | 3.5 | 0.04% |
| engine-nonoise | 3.4% | 0.675 | 93.5% | 0.61% | 10.5 | 0.04% |
| engine-bw | 5.4% | 0.912 | 66.8% | 0.15% | 7.0 | 0.04% |
| engine-oracle | 3.4% | 0.939 | 91.9% | 0.20% | 4.3 | 0.00% |

## Condition: ideal

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 2.9% | 0.942 | 100.0% | 9.08% | 6.6 | 0.04% |
| otsu | 0.2% | 0.942 | 79.8% | 0.03% | 2.3 | 0.04% |
| engine | 2.3% | 0.986 | 90.9% | 0.03% | 1.9 | 0.04% |
| engine-noresidual | 2.3% | 0.986 | 90.9% | 0.03% | 1.9 | 0.04% |
| engine-nonoise | 2.3% | 0.986 | 90.9% | 0.03% | 1.9 | 0.04% |
| engine-bw | 0.2% | 0.932 | 77.2% | 0.13% | 6.2 | 0.04% |
| engine-oracle | 2.0% | 0.985 | 91.1% | 0.11% | 2.8 | 0.00% |

## Condition: lowcontrast

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 2.3% | 0.923 | 100.0% | 27.30% | 7.5 | 0.05% |
| otsu | 0.1% | 0.934 | 87.6% | 0.00% | 0.2 | 0.05% |
| engine | 1.7% | 0.985 | 91.1% | 0.00% | 0.3 | 0.05% |
| engine-noresidual | 1.7% | 0.985 | 91.1% | 0.00% | 0.3 | 0.05% |
| engine-nonoise | 1.7% | 0.985 | 91.1% | 0.00% | 0.3 | 0.05% |
| engine-bw | 0.4% | 0.936 | 77.0% | 0.00% | 0.3 | 0.05% |
| engine-oracle | 1.7% | 0.987 | 90.9% | 0.00% | 0.6 | 0.00% |

## Condition: occluded

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 2.7% | 0.900 | 100.0% | 32.80% | 10.7 | 0.04% |
| otsu | 0.1% | 0.895 | 78.3% | 0.66% | 16.7 | 0.04% |
| engine | 1.7% | 0.967 | 86.9% | 1.03% | 8.2 | 0.04% |
| engine-noresidual | 1.8% | 0.967 | 86.9% | 1.03% | 8.2 | 0.04% |
| engine-nonoise | 1.7% | 0.967 | 86.9% | 1.03% | 8.2 | 0.04% |
| engine-bw | 1.7% | 0.926 | 76.2% | 0.18% | 7.8 | 0.04% |
| engine-oracle | 2.4% | 0.975 | 90.8% | 1.12% | 8.4 | 0.00% |

## Condition: shadow

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 33.5% | 0.768 | 100.0% | 42.73% | 47.9 | 0.04% |
| otsu | 31.5% | 0.626 | 70.3% | 24.95% | 110.2 | 0.04% |
| engine | 1.7% | 0.979 | 90.7% | 0.04% | 2.0 | 0.04% |
| engine-noresidual | 2.1% | 0.972 | 90.3% | 0.29% | 5.6 | 0.04% |
| engine-nonoise | 1.7% | 0.979 | 90.7% | 0.04% | 2.0 | 0.04% |
| engine-bw | 0.2% | 0.931 | 76.7% | 0.13% | 6.7 | 0.04% |
| engine-oracle | 2.0% | 0.977 | 90.8% | 0.12% | 3.0 | 0.00% |

## Condition: uneven

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 7.0% | 0.765 | 100.0% | 99.86% | 22.0 | 0.04% |
| otsu | 9.1% | 0.700 | 81.0% | 15.77% | 69.7 | 0.04% |
| engine | 1.7% | 0.980 | 90.7% | 0.06% | 2.4 | 0.04% |
| engine-noresidual | 1.7% | 0.980 | 90.7% | 0.06% | 2.4 | 0.04% |
| engine-nonoise | 1.7% | 0.977 | 90.6% | 0.06% | 2.4 | 0.04% |
| engine-bw | 1.4% | 0.929 | 76.4% | 0.14% | 6.7 | 0.04% |
| engine-oracle | 2.3% | 0.980 | 90.8% | 0.14% | 3.3 | 0.00% |

## Page: p01-clean

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 2.6% | 0.835 | 100.0% | 36.41% | 13.4 | 0.04% |
| otsu | 2.6% | 0.938 | 89.4% | 3.24% | 15.9 | 0.04% |
| engine | 0.0% | 0.987 | 100.0% | 0.14% | 2.1 | 0.04% |
| engine-noresidual | 0.0% | 0.986 | 100.0% | 0.16% | 2.5 | 0.04% |
| engine-nonoise | 0.0% | 0.959 | 100.0% | 0.16% | 2.9 | 0.04% |
| engine-bw | 0.1% | 0.953 | 99.2% | 0.07% | 4.4 | 0.04% |
| engine-oracle | 0.0% | 0.985 | 99.9% | 0.22% | 3.3 | 0.00% |

## Page: p02-dense

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 4.0% | 0.775 | 100.0% | 51.45% | 15.3 | 0.04% |
| otsu | 3.8% | 0.825 | 89.1% | 6.41% | 33.3 | 0.04% |
| engine | 0.2% | 0.969 | 99.6% | 0.17% | 2.5 | 0.04% |
| engine-noresidual | 0.2% | 0.968 | 99.6% | 0.18% | 2.9 | 0.04% |
| engine-nonoise | 0.4% | 0.939 | 99.6% | 0.25% | 3.5 | 0.04% |
| engine-bw | 0.5% | 0.916 | 97.6% | 0.08% | 4.9 | 0.04% |
| engine-oracle | 0.3% | 0.969 | 99.5% | 0.27% | 3.8 | 0.00% |

## Page: p03-faded

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 17.0% | 0.775 | 100.0% | 82.38% | 17.5 | 0.04% |
| otsu | 19.9% | 0.708 | 82.9% | 10.90% | 47.7 | 0.04% |
| engine | 1.0% | 0.969 | 92.9% | 0.13% | 2.8 | 0.04% |
| engine-noresidual | 1.2% | 0.967 | 92.5% | 0.22% | 3.5 | 0.04% |
| engine-nonoise | 1.7% | 0.920 | 93.0% | 0.30% | 4.1 | 0.04% |
| engine-bw | 8.3% | 0.912 | 77.7% | 0.05% | 3.3 | 0.04% |
| engine-oracle | 0.7% | 0.974 | 95.9% | 0.21% | 3.9 | 0.00% |

## Page: p04-table

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | – | 0.786 | 100.0% | 46.48% | 14.4 | 0.04% |
| otsu | – | 0.810 | 86.6% | 7.14% | 33.9 | 0.04% |
| engine | – | 0.959 | 99.3% | 0.13% | 2.1 | 0.04% |
| engine-noresidual | – | 0.959 | 99.3% | 0.15% | 2.6 | 0.04% |
| engine-nonoise | – | 0.929 | 99.2% | 0.18% | 3.0 | 0.04% |
| engine-bw | – | 0.901 | 96.1% | 0.07% | 4.1 | 0.04% |
| engine-oracle | – | 0.961 | 99.3% | 0.23% | 3.4 | 0.00% |

## Page: p05-color

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 14.5% | 0.839 | 100.0% | 48.36% | 14.2 | 0.04% |
| otsu | 8.5% | 0.874 | 73.3% | 5.88% | 31.2 | 0.04% |
| engine | 10.6% | 0.989 | 100.0% | 0.13% | 2.1 | 0.04% |
| engine-noresidual | 10.6% | 0.988 | 100.0% | 0.14% | 2.5 | 0.04% |
| engine-nonoise | 10.6% | 0.946 | 100.0% | 0.22% | 3.1 | 0.04% |
| engine-bw | 0.5% | 0.955 | 50.7% | 0.06% | 4.6 | 0.04% |
| engine-oracle | 10.8% | 0.985 | 100.0% | 0.22% | 3.4 | 0.00% |

## Page: p06-photo

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 1.3% | 0.844 | 100.0% | 41.41% | 13.9 | 0.04% |
| otsu | 1.3% | 0.735 | 55.8% | 2.95% | 21.6 | 0.04% |
| engine | 0.6% | 0.946 | 40.9% | 0.26% | 4.7 | 0.04% |
| engine-noresidual | 0.5% | 0.945 | 41.2% | 0.28% | 4.9 | 0.04% |
| engine-nonoise | 0.3% | 0.908 | 42.6% | 0.28% | 5.3 | 0.04% |
| engine-bw | 0.1% | 0.870 | 6.3% | 0.45% | 15.2 | 0.04% |
| engine-oracle | 1.3% | 0.948 | 41.1% | 0.29% | 3.7 | 0.00% |

## Page: p07-receipt

| Variant | OCR word err ↓ | SSIM ↑ | Faint ink kept ↑ | False ink ↓ | Paper std ↓ | Corner err ↓ |
|---|---|---|---|---|---|---|
| raw | 12.6% | 0.876 | 100.0% | 40.55% | 12.8 | 0.05% |
| otsu | 7.5% | 0.956 | 98.5% | 3.03% | 15.2 | 0.05% |
| engine | 0.0% | 0.990 | 98.9% | 0.20% | 2.6 | 0.05% |
| engine-noresidual | 0.0% | 0.989 | 98.8% | 0.24% | 3.2 | 0.05% |
| engine-nonoise | 0.0% | 0.972 | 98.9% | 0.20% | 3.0 | 0.05% |
| engine-bw | 0.7% | 0.984 | 98.2% | 0.06% | 2.6 | 0.05% |
| engine-oracle | 0.2% | 0.991 | 99.9% | 0.18% | 2.6 | 0.00% |


## Notes

- Synthetic captures only (56: 7 pages x 8 conditions). Real iPhone 12 photos
  of the printed pages go in `dataset/real/` and are scored the same way.
- `engine-noresidual` shows the effect of the shadow-edge pass added in 0.3:
  on hard shadows paper unevenness drops from 5.6 to 2.0 and false ink from
  0.29% to 0.04%.
