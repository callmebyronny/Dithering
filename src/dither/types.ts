export type DitherAlgorithm =
  | 'atkinson'
  | 'floyd-steinberg'
  | 'stucki'
  | 'bayer-2'
  | 'bayer-4'
  | 'bayer-8'
  | 'halftone'
  | 'noise';

export type RgbColor = [number, number, number];

export interface GradientMap {
  id: string;
  name: string;
  stops: RgbColor[];
}

export interface DitherParams {
  algorithm: DitherAlgorithm;
  pixelSize: number; // 1 to 12
  contrast: number; // -50 to 80
  brightness: number; // -50 to 50
  threshold: number; // -0.35 to 0.35 (bias)
  ditherAmount: number; // 0 to 1.5
  levels: number; // 2 to 6 tonal levels
  invert: boolean;
}

export interface DitherPreset {
  id: string;
  name: string;
  description: string;
  gradientMapId: string;
  params: DitherParams;
}

export interface MediaAnalysis {
  meanLuminance: number; // 0..255
  contrastStdDev: number; // 0..128
  edgeDensity: number; // 0..1
  saturation: number; // 0..1
  recommendedPresetId: string;
  recommendedGradientId: string;
  recommendedParams: DitherParams;
  reason: string;
}

export type MediaKind = 'image' | 'video' | 'motion';

export interface LoadedMedia {
  kind: MediaKind;
  name: string;
  width: number;
  height: number;
  src?: string;
  isSample?: boolean;
}
