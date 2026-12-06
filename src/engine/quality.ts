import type { CV } from './cv';
import type { Quad, RGBAImage } from './types';

/**
 * Sharpness (variance of the Laplacian) and brightness (mean luminance)
 * inside the page's bounding box, on a preview-sized frame.
 */
export function frameStats(cv: CV, img: RGBAImage, quad: Quad | null): { sharpness: number; brightness: number } {
  const src = cv.matFromImageData(img);
  const gray = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
  src.delete();
  let x0 = 0, y0 = 0, x1 = img.width, y1 = img.height;
  if (quad) {
    x0 = Math.max(0, Math.floor(Math.min(...quad.map((p) => p.x))));
    y0 = Math.max(0, Math.floor(Math.min(...quad.map((p) => p.y))));
    x1 = Math.min(img.width, Math.ceil(Math.max(...quad.map((p) => p.x))));
    y1 = Math.min(img.height, Math.ceil(Math.max(...quad.map((p) => p.y))));
  }
  // Inner 80% of the box, to stay off the page border.
  const mx = (x1 - x0) * 0.1, my = (y1 - y0) * 0.1;
  const rect = new cv.Rect(Math.round(x0 + mx), Math.round(y0 + my), Math.max(8, Math.round(x1 - x0 - 2 * mx)), Math.max(8, Math.round(y1 - y0 - 2 * my)));
  const roi = gray.roi(rect);
  const lap = new cv.Mat();
  cv.Laplacian(roi, lap, cv.CV_32F);
  const mean = new cv.Mat(), std = new cv.Mat();
  cv.meanStdDev(lap, mean, std);
  const sharpness = std.data64F[0] ** 2;
  const m2 = new cv.Mat(), s2 = new cv.Mat();
  cv.meanStdDev(roi, m2, s2);
  const brightness = m2.data64F[0];
  [gray, roi, lap, mean, std, m2, s2].forEach((m) => m.delete());
  return { sharpness, brightness };
}
