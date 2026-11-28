import { applyDitherToBuffer } from './engine';
import { buildGradientLut } from './presets';
import type { DitherParams, RgbColor } from './types';

const VERTEX_SHADER_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

uniform sampler2D u_tex;
uniform sampler2D u_lut;
uniform vec2 u_resolution;
uniform float u_pixelSize;
uniform int u_algo; // 0=bayer2, 1=bayer4, 2=bayer8, 3=halftone, 4=noise
uniform float u_contrast;
uniform float u_brightness;
uniform float u_threshold;
uniform float u_ditherAmount;
uniform float u_levels;
uniform float u_invert;

in vec2 v_uv;
out vec4 outColor;

float bayer2(ivec2 p) {
  int i = (p.y & 1) * 2 + (p.x & 1);
  if (i == 0) return -0.375;
  if (i == 1) return 0.125;
  if (i == 2) return 0.375;
  return -0.125;
}

float bayer4(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int idx = y * 4 + x;
  int m[16] = int[16](
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5
  );
  return (float(m[idx]) + 0.5) / 16.0 - 0.5;
}

float bayer8(ivec2 p) {
  int x = p.x & 7;
  int y = p.y & 7;
  int idx = y * 8 + x;
  int m[64] = int[64](
    0, 32, 8, 40, 2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44, 4, 36, 14, 46, 6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47, 7, 39, 13, 45, 5, 37,
    63, 31, 55, 23, 61, 29, 53, 21
  );
  return (float(m[idx]) + 0.5) / 64.0 - 0.5;
}

float halftone6(ivec2 p) {
  vec2 cell = vec2(float(p.x % 6), float(p.y % 6)) - vec2(2.5);
  float dist = length(cell) / 3.5355339;
  return dist - 0.5;
}

float interleavedNoise(vec2 p) {
  return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y)) - 0.5;
}

void main() {
  vec2 gridSize = max(vec2(1.0), floor(u_resolution / u_pixelSize));
  vec2 cellCoord = floor(v_uv * gridSize);
  vec2 sampleUv = (cellCoord + 0.5) / gridSize;

  vec4 texel = texture(u_tex, clamp(sampleUv, 0.0, 1.0));
  float lumRaw = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
  float lum = (lumRaw - 0.5) * u_contrast + 0.5 + u_brightness + u_threshold;
  if (u_invert > 0.5) lum = 1.0 - lum;

  ivec2 ip = ivec2(cellCoord);
  float d = 0.0;
  if (u_algo == 0) d = bayer2(ip);
  else if (u_algo == 1) d = bayer4(ip);
  else if (u_algo == 2) d = bayer8(ip);
  else if (u_algo == 3) d = halftone6(ip);
  else d = interleavedNoise(cellCoord);

  float maxLevel = max(1.0, u_levels - 1.0);
  float adjusted = lum + (d * u_ditherAmount) / maxLevel;
  float quantized = clamp(floor(adjusted * maxLevel + 0.5), 0.0, maxLevel) / maxLevel;

  vec3 mapped = texture(u_lut, vec2(quantized, 0.5)).rgb;
  outColor = vec4(mapped, texel.a);
}
`;

class WebGLOrderedRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private srcTex: WebGLTexture;
  private lutTex: WebGLTexture;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private disposed = false;

  constructor(width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;

    const vs = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Shader link failed');
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.program = prog;

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.srcTex = this.createTex(gl.LINEAR);
    this.lutTex = this.createTex(gl.NEAREST);

    const names = [
      'u_tex',
      'u_lut',
      'u_resolution',
      'u_pixelSize',
      'u_algo',
      'u_contrast',
      'u_brightness',
      'u_threshold',
      'u_ditherAmount',
      'u_levels',
      'u_invert',
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(prog, n);
    }
  }

  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || 'Shader compile error');
    }
    return shader;
  }

  private createTex(filter: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    return tex;
  }

  public updateLut(lutRgb: Uint8Array): void {
    const gl = this.gl;
    const rgba = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      rgba[i * 4] = lutRgb[i * 3];
      rgba[i * 4 + 1] = lutRgb[i * 3 + 1];
      rgba[i * 4 + 2] = lutRgb[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  }

  public render(
    source: TexImageSource,
    width: number,
    height: number,
    params: DitherParams
  ): HTMLCanvasElement {
    if (this.disposed) return this.canvas;
    const gl = this.gl;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1i(this.uniforms.u_tex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.uniform1i(this.uniforms.u_lut, 1);

    const algoMap: Record<string, number> = {
      'bayer-2': 0,
      'bayer-4': 1,
      'bayer-8': 2,
      halftone: 3,
      noise: 4,
    };

    gl.uniform2f(this.uniforms.u_resolution, width, height);
    gl.uniform1f(this.uniforms.u_pixelSize, Math.max(1, params.pixelSize));
    gl.uniform1i(this.uniforms.u_algo, algoMap[params.algorithm] ?? 1);
    gl.uniform1f(this.uniforms.u_contrast, Math.pow((100 + params.contrast) / 100, 1.45));
    gl.uniform1f(this.uniforms.u_brightness, params.brightness / 100);
    gl.uniform1f(this.uniforms.u_threshold, params.threshold);
    gl.uniform1f(this.uniforms.u_ditherAmount, params.ditherAmount);
    gl.uniform1f(this.uniforms.u_levels, Math.max(2, Math.min(8, Math.round(params.levels))));
    gl.uniform1f(this.uniforms.u_invert, params.invert ? 1 : 0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.gl.deleteTexture(this.srcTex);
    this.gl.deleteTexture(this.lutTex);
    this.gl.deleteProgram(this.program);
  }
}

/**
 * Hybrid DitherPipeline:
 * - Uses WebGL2 hardware shaders for Ordered/Halftone/Noise algorithms (< 1ms per frame).
 * - Uses zero-allocation typed-array CPU engine for Error Diffusion (Atkinson, Floyd-Steinberg, Stucki).
 * - Reuses scratch buffers for minimal GC overhead during high-FPS video playback.
 */
export class DitherPipeline {
  private scratchCanvas: HTMLCanvasElement;
  private scratchCtx: CanvasRenderingContext2D;
  private outSmallCanvas: HTMLCanvasElement;
  private outSmallCtx: CanvasRenderingContext2D;
  private dstBuffer: Uint8ClampedArray = new Uint8ClampedArray(0);
  private outImageData: ImageData | null = null;
  private lutRgb: Uint8Array = buildGradientLut([
    [10, 10, 12],
    [244, 244, 245],
  ]);
  private webgl: WebGLOrderedRenderer | null = null;
  private webglFailed = false;

  constructor() {
    this.scratchCanvas = document.createElement('canvas');
    this.scratchCtx = this.scratchCanvas.getContext('2d', { willReadFrequently: true })!;
    this.outSmallCanvas = document.createElement('canvas');
    this.outSmallCtx = this.outSmallCanvas.getContext('2d')!;
  }

  public setGradientStops(stops: RgbColor[]): void {
    this.lutRgb = buildGradientLut(stops);
    if (this.webgl) {
      this.webgl.updateLut(this.lutRgb);
    }
  }

  private ensureWebGL(width: number, height: number): WebGLOrderedRenderer | null {
    if (this.webglFailed) return null;
    if (!this.webgl) {
      try {
        this.webgl = new WebGLOrderedRenderer(width, height);
        this.webgl.updateLut(this.lutRgb);
      } catch {
        this.webglFailed = true;
        return null;
      }
    }
    return this.webgl;
  }

  public renderFrame(
    source: CanvasImageSource,
    targetCanvas: HTMLCanvasElement,
    width: number,
    height: number,
    params: DitherParams,
    showOriginal = false
  ): { latencyMs: number; backend: 'webgl' | 'cpu' | 'passthrough' } {
    const start = performance.now();
    if (targetCanvas.width !== width || targetCanvas.height !== height) {
      targetCanvas.width = width;
      targetCanvas.height = height;
    }

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return { latencyMs: 0, backend: 'passthrough' };

    if (showOriginal) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(source, 0, 0, width, height);
      return { latencyMs: performance.now() - start, backend: 'passthrough' };
    }

    const isOrdered =
      params.algorithm === 'bayer-2' ||
      params.algorithm === 'bayer-4' ||
      params.algorithm === 'bayer-8' ||
      params.algorithm === 'halftone' ||
      params.algorithm === 'noise';

    if (isOrdered) {
      const glRenderer = this.ensureWebGL(width, height);
      if (glRenderer && (source instanceof HTMLImageElement || source instanceof HTMLVideoElement || source instanceof HTMLCanvasElement || source instanceof ImageBitmap)) {
        const glCanvas = glRenderer.render(source as TexImageSource, width, height, params);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(glCanvas, 0, 0, width, height);
        return { latencyMs: performance.now() - start, backend: 'webgl' };
      }
    }

    // CPU path (Error diffusion or WebGL fallback)
    const pixelSize = Math.max(1, Math.round(params.pixelSize));
    const sw = Math.max(1, Math.floor(width / pixelSize));
    const sh = Math.max(1, Math.floor(height / pixelSize));

    if (this.scratchCanvas.width !== sw || this.scratchCanvas.height !== sh) {
      this.scratchCanvas.width = sw;
      this.scratchCanvas.height = sh;
      this.outSmallCanvas.width = sw;
      this.outSmallCanvas.height = sh;
      this.outImageData = this.outSmallCtx.createImageData(sw, sh);
      this.dstBuffer = new Uint8ClampedArray(sw * sh * 4);
    }

    this.scratchCtx.imageSmoothingEnabled = true;
    this.scratchCtx.drawImage(source, 0, 0, sw, sh);
    const srcImageData = this.scratchCtx.getImageData(0, 0, sw, sh);

    applyDitherToBuffer(
      srcImageData.data,
      this.dstBuffer,
      sw,
      sh,
      params,
      this.lutRgb
    );

    if (!this.outImageData || this.outImageData.width !== sw || this.outImageData.height !== sh) {
      this.outImageData = this.outSmallCtx.createImageData(sw, sh);
    }
    this.outImageData.data.set(this.dstBuffer);
    this.outSmallCtx.putImageData(this.outImageData, 0, 0);

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.outSmallCanvas, 0, 0, width, height);

    return { latencyMs: performance.now() - start, backend: 'cpu' };
  }

  public dispose(): void {
    this.webgl?.dispose();
    this.webgl = null;
  }
}
