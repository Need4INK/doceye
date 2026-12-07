/** RGBA image, layout-compatible with the browser's ImageData. */
export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Point {
  x: number;
  y: number;
}

/** Page corners in source-image pixels: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point];

export type OutputMode = 'auto' | 'color' | 'gray' | 'bw';

/**
 * Everything needed to re-render a page from its original capture.
 * Stored next to the original so newer engine versions can re-process old scans.
 */
export interface Recipe {
  engineVersion: string;
  /** Page corners in the original image. Absent = detect automatically. */
  quad?: Quad;
  mode: OutputMode;
  /** Extra clockwise rotation applied after rectification, in degrees. */
  rotation: 0 | 90 | 180 | 270;
}

export interface PageSize {
  /** Physical size in millimetres, when known or snapped. */
  widthMm: number;
  heightMm: number;
  /** Name of the standard size it was snapped to, if any. */
  standard?: string;
  dpi: number;
}

export interface ProcessResult {
  image: RGBAImage;
  /** Mode actually used (auto resolved). */
  mode: Exclude<OutputMode, 'auto'>;
  quad: Quad;
  page: PageSize;
  /** Diagnostics useful for the UI and the harness. */
  info: {
    detected: boolean;
    detectionScore: number;
    focalEstimate?: number;
    aspect: number;
    /** Estimated noise std as a share of white (0..1). */
    noise?: number;
    /** Clockwise rotation applied automatically to make the text upright. */
    orientation?: number;
    timingsMs: Record<string, number>;
  };
}
