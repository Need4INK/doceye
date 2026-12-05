// Loads OpenCV.js once. Works in Node (harness) and in a browser Worker.
import cvModule from '@techstark/opencv-js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CV = any;

let ready: Promise<CV> | null = null;

export function loadCV(): Promise<CV> {
  if (ready) return ready;
  ready = new Promise<CV>((resolve) => {
    const m = cvModule as CV;
    if (m instanceof Promise) {
      m.then((cv: CV) => resolve(cv));
    } else if (m.Mat) {
      resolve(m);
    } else {
      m.onRuntimeInitialized = () => resolve(m);
    }
  });
  return ready;
}
