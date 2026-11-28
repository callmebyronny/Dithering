import type { DitherAlgorithm, DitherPreset, GradientMap, RgbColor } from './types';

export const ALGORITHM_OPTIONS: { id: DitherAlgorithm; label: string; fastGpu: boolean }[] = [
  { id: 'atkinson', label: 'Atkinson', fastGpu: false },
  { id: 'floyd-steinberg', label: 'Floyd-Steinberg', fastGpu: false },
  { id: 'stucki', label: 'Stucki', fastGpu: false },
  { id: 'bayer-4', label: 'Bayer 4×4', fastGpu: true },
  { id: 'bayer-8', label: 'Bayer 8×8', fastGpu: true },
  { id: 'bayer-2', label: 'Bayer 2×2', fastGpu: true },
  { id: 'halftone', label: 'Meio-tom', fastGpu: true },
  { id: 'noise', label: 'Ruído Fino', fastGpu: true },
];

export const GRADIENT_MAPS: GradientMap[] = [
  {
    id: 'mono',
    name: 'Monocromático',
    stops: [
      [10, 10, 12],
      [244, 244, 245],
    ],
  },
  {
    id: 'nanquim',
    name: 'Papel & Nanquim',
    stops: [
      [22, 20, 18],
      [120, 114, 104],
      [242, 236, 224],
    ],
  },
  {
    id: 'phosphor',
    name: 'Fósforo CRT',
    stops: [
      [5, 16, 10],
      [28, 138, 72],
      [175, 255, 194],
    ],
  },
  {
    id: 'amber',
    name: 'Âmbar Terminal',
    stops: [
      [18, 10, 4],
      [196, 106, 14],
      [255, 214, 112],
    ],
  },
  {
    id: 'cyanotype',
    name: 'Cianotipo',
    stops: [
      [11, 24, 54],
      [48, 102, 190],
      [234, 244, 255],
    ],
  },
  {
    id: 'risograph',
    name: 'Riso Vermelho',
    stops: [
      [24, 18, 34],
      [230, 62, 48],
      [250, 243, 232],
    ],
  },
  {
    id: 'gameboy',
    name: 'Portátil 4-Bit',
    stops: [
      [15, 56, 15],
      [48, 98, 48],
      [139, 172, 15],
      [155, 188, 15],
    ],
  },
  {
    id: 'thermal',
    name: 'Infravermelho',
    stops: [
      [14, 12, 42],
      [150, 32, 110],
      [242, 112, 42],
      [255, 238, 168],
    ],
  },
];

export const DITHER_PRESETS: DitherPreset[] = [
  {
    id: 'editorial-atkinson',
    name: 'Editorial Atkinson',
    description: 'Contraste nítido que preserva brancos puros e detalhes.',
    gradientMapId: 'nanquim',
    params: {
      algorithm: 'atkinson',
      pixelSize: 2,
      contrast: 18,
      brightness: 4,
      threshold: 0,
      ditherAmount: 1.0,
      levels: 2,
      invert: false,
    },
  },
  {
    id: 'bayer-retro',
    name: 'Bayer Matriz 4×4',
    description: 'Trama geométrica clássica e ultra rápida para vídeos.',
    gradientMapId: 'mono',
    params: {
      algorithm: 'bayer-4',
      pixelSize: 3,
      contrast: 12,
      brightness: 0,
      threshold: 0,
      ditherAmount: 1.0,
      levels: 2,
      invert: false,
    },
  },
  {
    id: 'fine-bayer-8',
    name: 'Trama Fina 8×8',
    description: 'Gradações suaves em alta frequência sem perda de nitidez.',
    gradientMapId: 'cyanotype',
    params: {
      algorithm: 'bayer-8',
      pixelSize: 2,
      contrast: 8,
      brightness: 2,
      threshold: 0,
      ditherAmount: 0.95,
      levels: 3,
      invert: false,
    },
  },
  {
    id: 'floyd-natural',
    name: 'Difusão Natural',
    description: 'Reprodução fotográfica orgânica via Floyd-Steinberg.',
    gradientMapId: 'mono',
    params: {
      algorithm: 'floyd-steinberg',
      pixelSize: 2,
      contrast: 10,
      brightness: 0,
      threshold: 0,
      ditherAmount: 1.0,
      levels: 2,
      invert: false,
    },
  },
  {
    id: 'halftone-print',
    name: 'Meio-Tom Gráfico',
    description: 'Pontos circulares inspirados em impressão serigráfica.',
    gradientMapId: 'risograph',
    params: {
      algorithm: 'halftone',
      pixelSize: 4,
      contrast: 20,
      brightness: 2,
      threshold: 0,
      ditherAmount: 1.05,
      levels: 2,
      invert: false,
    },
  },
  {
    id: 'crt-phosphor',
    name: 'Monitor Fósforo',
    description: 'Estética retro-computacional de baixa latência.',
    gradientMapId: 'phosphor',
    params: {
      algorithm: 'bayer-4',
      pixelSize: 3,
      contrast: 16,
      brightness: 4,
      threshold: -0.02,
      ditherAmount: 1.0,
      levels: 3,
      invert: false,
    },
  },
];

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex([r, g, b]: RgbColor): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Builds a 256-entry RGB lookup table (length = 256 * 3 = 768)
 * by linearly interpolating across gradient stops.
 */
export function buildGradientLut(stops: RgbColor[]): Uint8Array {
  const lut = new Uint8Array(256 * 3);
  if (stops.length === 0) {
    for (let i = 0; i < 256; i++) {
      lut[i * 3] = i;
      lut[i * 3 + 1] = i;
      lut[i * 3 + 2] = i;
    }
    return lut;
  }
  if (stops.length === 1) {
    const [r, g, b] = stops[0];
    for (let i = 0; i < 256; i++) {
      lut[i * 3] = r;
      lut[i * 3 + 1] = g;
      lut[i * 3 + 2] = b;
    }
    return lut;
  }

  const segments = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const scaled = t * segments;
    const idx = Math.min(segments - 1, Math.floor(scaled));
    const localT = scaled - idx;
    const c0 = stops[idx];
    const c1 = stops[idx + 1];

    lut[i * 3] = Math.round(c0[0] + (c1[0] - c0[0]) * localT);
    lut[i * 3 + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * localT);
    lut[i * 3 + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * localT);
  }

  return lut;
}

export function getGradientCss(stops: RgbColor[]): string {
  if (stops.length === 0) return 'linear-gradient(90deg, #000, #fff)';
  if (stops.length === 1) return rgbToHex(stops[0]);
  const parts = stops.map((c, idx) => {
    const pct = Math.round((idx / (stops.length - 1)) * 100);
    return `${rgbToHex(c)} ${pct}%`;
  });
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}
