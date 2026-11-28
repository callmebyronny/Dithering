import { DITHER_PRESETS } from './presets';
import type { DitherParams, MediaAnalysis, MediaKind } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Analyzes luminance distribution, contrast spread, edge density, and color saturation
 * on raw RGBA pixel data to automatically select optimal dithering parameters.
 */
export function analyzeImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mediaKind: MediaKind = 'image',
  targetWidth: number = width,
  targetHeight: number = height
): MediaAnalysis {
  const totalPixels = width * height;
  if (totalPixels === 0 || data.length < 4) {
    const fallback = DITHER_PRESETS[0];
    return {
      meanLuminance: 128,
      contrastStdDev: 48,
      edgeDensity: 0.15,
      saturation: 0,
      recommendedPresetId: fallback.id,
      recommendedGradientId: fallback.gradientMapId,
      recommendedParams: { ...fallback.params },
      reason: 'Configuração equilibrada aplicada automaticamente.',
    };
  }

  // Strided sampling for < 2ms analysis even on large frames
  const stride = Math.max(1, Math.floor(Math.sqrt(totalPixels / 8000)));
  let count = 0;
  let sumLum = 0;
  let sumLumSq = 0;
  let sumSat = 0;
  let edgeSum = 0;
  let edgeCount = 0;

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumLum += lum;
      sumLumSq += lum * lum;

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      sumSat += maxC > 0 ? (maxC - minC) / maxC : 0;

      if (x + stride < width) {
        const rightIdx = (y * width + (x + stride)) * 4;
        const rightLum =
          0.2126 * data[rightIdx] +
          0.7152 * data[rightIdx + 1] +
          0.0722 * data[rightIdx + 2];
        edgeSum += Math.abs(lum - rightLum) / 255;
        edgeCount++;
      }

      count++;
    }
  }

  const meanLuminance = count > 0 ? sumLum / count : 128;
  const variance = count > 0 ? Math.max(0, sumLumSq / count - meanLuminance * meanLuminance) : 0;
  const contrastStdDev = Math.sqrt(variance);
  const edgeDensity = edgeCount > 0 ? edgeSum / edgeCount : 0.1;
  const saturation = count > 0 ? sumSat / count : 0;

  // Determine optimal algorithm & preset based on media kind and image statistics
  const isMotion = mediaKind === 'video' || mediaKind === 'motion';

  let recommendedPresetId = 'editorial-atkinson';
  let recommendedGradientId = 'nanquim';
  let algorithm: DitherParams['algorithm'] = 'atkinson';
  const maxDim = Math.max(targetWidth, targetHeight);
  let pixelSize = Math.max(2, Math.min(4, Math.round(maxDim / 460)));
  let levels = 2;
  let reason = '';

  if (isMotion) {
    // For video/motion, ordered dithering guarantees zero temporal flicker and sub-millisecond latency
    if (edgeDensity > 0.11) {
      algorithm = 'bayer-4';
      recommendedPresetId = 'bayer-retro';
      recommendedGradientId = saturation > 0.28 ? 'risograph' : 'mono';
      pixelSize = Math.max(2, Math.min(4, pixelSize));
      reason = 'Bayer 4×4 aplicado para movimento fluido e baixa latência.';
    } else {
      algorithm = 'bayer-8';
      recommendedPresetId = 'fine-bayer-8';
      recommendedGradientId = saturation > 0.25 ? 'cyanotype' : 'phosphor';
      levels = 3;
      reason = 'Matriz 8×8 escolhida para gradientes contínuos em vídeo.';
    }
  } else {
    if (edgeDensity > 0.12 && contrastStdDev > 45) {
      algorithm = 'atkinson';
      recommendedPresetId = 'editorial-atkinson';
      recommendedGradientId = saturation < 0.15 ? 'nanquim' : 'mono';
      reason = 'Atkinson aplicado pelo alto detalhe e contornos definidos.';
    } else if (contrastStdDev < 36) {
      algorithm = 'floyd-steinberg';
      recommendedPresetId = 'floyd-natural';
      recommendedGradientId = saturation > 0.3 ? 'cyanotype' : 'mono';
      levels = 2;
      reason = 'Floyd-Steinberg selecionado para equilibrar tons médios.';
    } else if (edgeDensity < 0.065) {
      algorithm = 'bayer-8';
      recommendedPresetId = 'fine-bayer-8';
      recommendedGradientId = saturation > 0.25 ? 'risograph' : 'cyanotype';
      levels = 3;
      reason = 'Trama Bayer 8×8 aplicada para suavizar gradientes.';
    } else {
      algorithm = 'atkinson';
      recommendedPresetId = 'editorial-atkinson';
      recommendedGradientId = saturation > 0.32 ? 'amber' : 'nanquim';
      reason = 'Difusão Atkinson aplicada para preservar textura e volume.';
    }
  }

  // Only compensate brightness aggressively on flat under/over-exposed media;
  // preserve deep darks on high-contrast chiaroscuro scenes.
  const isChiaroscuro = contrastStdDev >= 42;
  const rawBrightness = (128 - meanLuminance) * (isChiaroscuro ? 0.06 : 0.22);
  const brightness = Math.round(clamp(rawBrightness, isChiaroscuro ? -8 : -20, isChiaroscuro ? 6 : 20));
  const contrast = Math.round(clamp((54 - contrastStdDev) * 0.45 + 12, 0, 36));

  const recommendedParams: DitherParams = {
    algorithm,
    pixelSize,
    contrast,
    brightness,
    threshold: 0,
    ditherAmount: 1.0,
    levels,
    invert: false,
  };

  return {
    meanLuminance,
    contrastStdDev,
    edgeDensity,
    saturation,
    recommendedPresetId,
    recommendedGradientId,
    recommendedParams,
    reason,
  };
}
