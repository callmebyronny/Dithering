import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGradientLut } from './presets';
import { analyzeImageData } from './analyze';
import { applyDitherToBuffer } from './engine';
import type { DitherParams } from './types';

test('buildGradientLut interpolates multi-stop ramps accurately', () => {
  const lut = buildGradientLut([
    [0, 0, 0],
    [255, 128, 64],
  ]);

  assert.equal(lut.length, 256 * 3);
  assert.deepEqual([lut[0], lut[1], lut[2]], [0, 0, 0]);
  assert.deepEqual([lut[255 * 3], lut[255 * 3 + 1], lut[255 * 3 + 2]], [255, 128, 64]);
  // Midpoint roughly half
  assert.ok(lut[128 * 3] >= 127 && lut[128 * 3] <= 129);
});

test('analyzeImageData compensates dark vs bright images and selects video-friendly ordered algo for motion', () => {
  const w = 16;
  const h = 16;
  const dark = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < dark.length; i += 4) {
    dark[i] = 24;
    dark[i + 1] = 24;
    dark[i + 2] = 24;
    dark[i + 3] = 255;
  }

  const darkAnalysis = analyzeImageData(dark, w, h, 'image');
  assert.ok(darkAnalysis.meanLuminance < 30);
  assert.ok(darkAnalysis.recommendedParams.brightness > 10);

  const bright = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < bright.length; i += 4) {
    bright[i] = 235;
    bright[i + 1] = 235;
    bright[i + 2] = 235;
    bright[i + 3] = 255;
  }

  const brightAnalysis = analyzeImageData(bright, w, h, 'image');
  assert.ok(brightAnalysis.recommendedParams.brightness < -10);

  const motionAnalysis = analyzeImageData(dark, w, h, 'video');
  assert.ok(
    motionAnalysis.recommendedParams.algorithm === 'bayer-4' ||
      motionAnalysis.recommendedParams.algorithm === 'bayer-8'
  );
});

test('applyDitherToBuffer produces exact palette colors across all algorithms and supports invert', () => {
  const w = 12;
  const h = 12;
  const src = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const v = Math.round(((x + y) / (w + h - 2)) * 255);
      src[idx] = v;
      src[idx + 1] = v;
      src[idx + 2] = v;
      src[idx + 3] = 255;
    }
  }

  const shadow: [number, number, number] = [10, 20, 30];
  const highlight: [number, number, number] = [240, 230, 210];
  const lut = buildGradientLut([shadow, highlight]);

  const algos: DitherParams['algorithm'][] = [
    'bayer-2',
    'bayer-4',
    'bayer-8',
    'halftone',
    'noise',
    'floyd-steinberg',
    'atkinson',
    'stucki',
  ];

  for (const algorithm of algos) {
    const dst = new Uint8ClampedArray(w * h * 4);
    applyDitherToBuffer(
      src,
      dst,
      w,
      h,
      {
        algorithm,
        pixelSize: 1,
        contrast: 0,
        brightness: 0,
        threshold: 0,
        ditherAmount: 1,
        levels: 2,
        invert: false,
      },
      lut
    );

    let shadowCount = 0;
    let highlightCount = 0;
    for (let i = 0; i < dst.length; i += 4) {
      const isShadow = dst[i] === shadow[0] && dst[i + 1] === shadow[1] && dst[i + 2] === shadow[2];
      const isHighlight =
        dst[i] === highlight[0] && dst[i + 1] === highlight[1] && dst[i + 2] === highlight[2];
      assert.ok(isShadow || isHighlight, `Unexpected pixel color for ${algorithm}`);
      assert.equal(dst[i + 3], 255);
      if (isShadow) shadowCount++;
      if (isHighlight) highlightCount++;
    }
    assert.ok(shadowCount > 0 && highlightCount > 0, `Expected both tones for ${algorithm}`);
  }

  // Verify invert flips pure black -> highlight
  const black = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
  const out = new Uint8ClampedArray(16);
  applyDitherToBuffer(
    black,
    out,
    2,
    2,
    {
      algorithm: 'atkinson',
      pixelSize: 1,
      contrast: 0,
      brightness: 0,
      threshold: 0,
      ditherAmount: 1,
      levels: 2,
      invert: true,
    },
    lut
  );
  assert.deepEqual([out[0], out[1], out[2]], highlight);
});
