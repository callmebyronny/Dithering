import type { DitherParams } from './types';

// Pre-normalized ordered matrices in range [-0.5, +0.5]
const BAYER_2 = new Float32Array([
  -0.375, 0.125,
  0.375, -0.125,
]);

const BAYER_4 = new Float32Array([
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => (v + 0.5) / 16 - 0.5));

const BAYER_8 = new Float32Array([
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64 - 0.5));

// 6x6 radial halftone threshold screen normalized to [-0.5, +0.5]
const HALFTONE_6 = (() => {
  const size = 6;
  const arr = new Float32Array(size * size);
  const center = (size - 1) / 2;
  const maxDist = Math.hypot(center, center);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - center, y - center) / maxDist;
      arr[y * size + x] = dist - 0.5;
    }
  }
  return arr;
})();

// Reusable rolling 3-row buffer to avoid per-frame allocations during 60fps error diffusion
let cachedStride = 0;
let rollingRows: [Float32Array, Float32Array, Float32Array] = [
  new Float32Array(0),
  new Float32Array(0),
  new Float32Array(0),
];

function getRollingRows(width: number): [Float32Array, Float32Array, Float32Array] {
  const stride = width + 4;
  if (stride > cachedStride) {
    cachedStride = stride;
    rollingRows = [
      new Float32Array(stride),
      new Float32Array(stride),
      new Float32Array(stride),
    ];
  } else {
    rollingRows[0].fill(0, 0, stride);
    rollingRows[1].fill(0, 0, stride);
    rollingRows[2].fill(0, 0, stride);
  }
  return rollingRows;
}

/**
 * Interleaved Gradient Noise (fast deterministic spatial hash in [-0.5, +0.5])
 */
function interleavedNoise(x: number, y: number): number {
  const n = 52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1);
  return (n - Math.floor(n)) - 0.5;
}

/**
 * Applies dithering and gradient-map LUT coloring directly from `src` RGBA buffer to `dst` RGBA buffer.
 * Both buffers must have length >= width * height * 4.
 * `lutRgb` must be a 256 * 3 Uint8Array built via `buildGradientLut`.
 */
export function applyDitherToBuffer(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  width: number,
  height: number,
  params: DitherParams,
  lutRgb: Uint8Array
): void {
  if (width <= 0 || height <= 0) return;

  const levels = Math.max(2, Math.min(8, Math.round(params.levels)));
  const maxLevel = levels - 1;
  const contrastFactor = Math.pow((100 + params.contrast) / 100, 1.45);
  const brightnessOffset = params.brightness / 100;
  const thresholdBias = params.threshold;
  const ditherAmount = params.ditherAmount;
  const invert = params.invert;
  const algo = params.algorithm;

  const isErrorDiffusion =
    algo === 'floyd-steinberg' || algo === 'atkinson' || algo === 'stucki';

  if (!isErrorDiffusion) {
    // Fast per-pixel ordered / procedural pass
    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      for (let x = 0; x < width; x++) {
        const idx = (rowOffset + x) * 4;
        const lumRaw =
          (0.2126 * src[idx] + 0.7152 * src[idx + 1] + 0.0722 * src[idx + 2]) / 255;

        let lum = (lumRaw - 0.5) * contrastFactor + 0.5 + brightnessOffset + thresholdBias;
        if (invert) lum = 1 - lum;

        let dither = 0;
        if (algo === 'bayer-2') {
          dither = BAYER_2[(y & 1) * 2 + (x & 1)];
        } else if (algo === 'bayer-4') {
          dither = BAYER_4[(y & 3) * 4 + (x & 3)];
        } else if (algo === 'bayer-8') {
          dither = BAYER_8[(y & 7) * 8 + (x & 7)];
        } else if (algo === 'halftone') {
          dither = HALFTONE_6[(y % 6) * 6 + (x % 6)];
        } else {
          dither = interleavedNoise(x, y);
        }

        const adjusted = lum + (dither * ditherAmount) / maxLevel;
        const quantized = Math.max(0, Math.min(maxLevel, Math.round(adjusted * maxLevel)));
        const lutIdx = Math.round((quantized / maxLevel) * 255) * 3;

        dst[idx] = lutRgb[lutIdx];
        dst[idx + 1] = lutRgb[lutIdx + 1];
        dst[idx + 2] = lutRgb[lutIdx + 2];
        dst[idx + 3] = src[idx + 3];
      }
    }
    return;
  }

  // Error-diffusion pass using 3-row rolling buffer (zero per-frame heap allocation)
  const stride = width + 4;
  const rows = getRollingRows(width);
  let r0 = rows[0];
  let r1 = rows[1];
  let r2 = rows[2];

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const idx = (rowOffset + x) * 4;
      const lumRaw =
        (0.2126 * src[idx] + 0.7152 * src[idx + 1] + 0.0722 * src[idx + 2]) / 255;

      let lum = (lumRaw - 0.5) * contrastFactor + 0.5 + brightnessOffset + thresholdBias;
      if (invert) lum = 1 - lum;

      const bx = x + 2;
      const val = Math.max(0, Math.min(1, lum + r0[bx]));
      const quantizedLevel = Math.round(val * maxLevel);
      const quantizedVal = quantizedLevel / maxLevel;
      const err = (val - quantizedVal) * ditherAmount;

      const lutIdx = Math.round(quantizedVal * 255) * 3;
      dst[idx] = lutRgb[lutIdx];
      dst[idx + 1] = lutRgb[lutIdx + 1];
      dst[idx + 2] = lutRgb[lutIdx + 2];
      dst[idx + 3] = src[idx + 3];

      if (algo === 'floyd-steinberg') {
        r0[bx + 1] += err * (7 / 16);
        r1[bx - 1] += err * (3 / 16);
        r1[bx] += err * (5 / 16);
        r1[bx + 1] += err * (1 / 16);
      } else if (algo === 'atkinson') {
        const w = err / 8;
        r0[bx + 1] += w;
        r0[bx + 2] += w;
        r1[bx - 1] += w;
        r1[bx] += w;
        r1[bx + 1] += w;
        r2[bx] += w;
      } else {
        // Stucki (divisor 42)
        const w = err / 42;
        r0[bx + 1] += w * 8;
        r0[bx + 2] += w * 4;
        r1[bx - 2] += w * 2;
        r1[bx - 1] += w * 4;
        r1[bx] += w * 8;
        r1[bx + 1] += w * 4;
        r1[bx + 2] += w * 2;
        r2[bx - 2] += w;
        r2[bx - 1] += w * 2;
        r2[bx] += w * 4;
        r2[bx + 1] += w * 2;
        r2[bx + 2] += w;
      }
    }

    // Rotate rolling rows: r0 becomes recycled r2 (cleared)
    const expired = r0;
    expired.fill(0, 0, stride);
    r0 = r1;
    r1 = r2;
    r2 = expired;
  }
}
