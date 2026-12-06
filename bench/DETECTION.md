# Page detection benchmark

56 synthetic captures (7 pages x 8 conditions). Live = 640 px preview frame, no refinement. Final = full 12 MP still with sub-pixel side refinement. Found = corner error under 1% of the page diagonal. Times on a desktop CPU in Node.

| Condition | Live found | Live corner err | Live ms | Final found | Final corner err | Final ms |
|---|---|---|---|---|---|---|
| angle | 7/7 | 0.23% | 52 | 7/7 | 0.041% | 242 |
| clutter | 7/7 | 0.28% | 56 | 7/7 | 0.052% | 239 |
| dim | 7/7 | 0.18% | 54 | 7/7 | 0.038% | 238 |
| ideal | 7/7 | 0.17% | 56 | 7/7 | 0.037% | 248 |
| lowcontrast | 7/7 | 0.18% | 48 | 7/7 | 0.047% | 241 |
| occluded | 7/7 | 0.28% | 49 | 7/7 | 0.036% | 239 |
| shadow | 7/7 | 0.24% | 56 | 7/7 | 0.037% | 243 |
| uneven | 7/7 | 0.24% | 49 | 7/7 | 0.038% | 242 |
| **all** | 56/56 | 0.23% | 52 | 56/56 | 0.041% | 241 |
