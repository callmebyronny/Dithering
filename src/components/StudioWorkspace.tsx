import { Camera, Eye, EyeOff, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { DitherPipeline } from '../dither/pipeline';
import { GRADIENT_MAPS } from '../dither/presets';
import type { DitherParams, LoadedMedia, MediaAnalysis, RgbColor } from '../dither/types';
import { renderSampleMotionFrame, SAMPLE_MOTION_DURATION } from '../utils/sampleMotion';
import { ControlPanel } from './ControlPanel';

export interface StudioWorkspaceHandle {
  exportPng: () => void;
  exportVideo: (onProgress: (p: number) => void) => Promise<void>;
}

interface StudioWorkspaceProps {
  media: LoadedMedia;
  imageEl: HTMLImageElement | null;
  videoEl: HTMLVideoElement | null;
  params: DitherParams;
  activePresetId: string | null;
  activeGradientId: string;
  customStops: [RgbColor, RgbColor];
  analysis: MediaAnalysis | null;
  onSelectPreset: (presetId: string) => void;
  onSelectGradient: (gradientId: string) => void;
  onUpdateCustomStops: (stops: [RgbColor, RgbColor]) => void;
  onUpdateParams: (patch: Partial<DitherParams>) => void;
  onRunSmartAuto: () => void;
  onNotify: (msg: string) => void;
}

export const StudioWorkspace = forwardRef<StudioWorkspaceHandle, StudioWorkspaceProps>(
  function StudioWorkspace(
    {
      media,
      imageEl,
      videoEl,
      params,
      activePresetId,
      activeGradientId,
      customStops,
      analysis,
      onSelectPreset,
      onSelectGradient,
      onUpdateCustomStops,
      onUpdateParams,
      onRunSmartAuto,
      onNotify,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const motionCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const pipelineRef = useRef<DitherPipeline | null>(null);

    const isMotion = media.kind === 'video' || media.kind === 'motion';

    const [showOriginal, setShowOriginal] = useState(false);
    const [isPlaying, setIsPlaying] = useState(true);
    const [targetFps, setTargetFps] = useState<24 | 30 | 60>(30);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(
      media.kind === 'motion' ? SAMPLE_MOTION_DURATION : 0
    );
    const [metrics, setMetrics] = useState({ fps: 0, latencyMs: 0 });

    // Refs for zero-teardown 60fps loop access
    const paramsRef = useRef(params);
    const showOriginalRef = useRef(showOriginal);
    const isPlayingRef = useRef(isPlaying);
    const targetFpsRef = useRef(targetFps);
    const currentTimeRef = useRef(currentTime);

    paramsRef.current = params;
    showOriginalRef.current = showOriginal;
    isPlayingRef.current = isPlaying;
    targetFpsRef.current = targetFps;

    const getActiveStops = useCallback((): RgbColor[] => {
      if (activeGradientId === 'custom') return customStops;
      const found = GRADIENT_MAPS.find((g) => g.id === activeGradientId);
      return found ? found.stops : GRADIENT_MAPS[0].stops;
    }, [activeGradientId, customStops]);

    // Compute bounded render dimensions for smooth real-time throughput
    const getRenderDimensions = useCallback(() => {
      const maxDim = isMotion ? 960 : 1440;
      const scale = Math.min(1, maxDim / Math.max(media.width, media.height));
      return {
        w: Math.max(2, Math.round(media.width * scale)),
        h: Math.max(2, Math.round(media.height * scale)),
      };
    }, [isMotion, media.height, media.width]);

    // Initialize pipeline once
    useEffect(() => {
      const pipeline = new DitherPipeline();
      pipeline.setGradientStops(getActiveStops());
      pipelineRef.current = pipeline;
      return () => {
        pipeline.dispose();
        pipelineRef.current = null;
      };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Sync gradient LUT whenever stops change
    useEffect(() => {
      const pipeline = pipelineRef.current;
      if (!pipeline) return;
      pipeline.setGradientStops(getActiveStops());
    }, [getActiveStops]);

    // Render static image immediately when params or gradient change
    useEffect(() => {
      if (media.kind !== 'image' || !imageEl || !canvasRef.current || !pipelineRef.current) {
        return;
      }
      const { w, h } = getRenderDimensions();
      const res = pipelineRef.current.renderFrame(
        imageEl,
        canvasRef.current,
        w,
        h,
        params,
        showOriginal
      );
      setMetrics((prev) => ({ ...prev, latencyMs: res.latencyMs }));
    }, [
      media.kind,
      imageEl,
      params,
      showOriginal,
      activeGradientId,
      customStops,
      getRenderDimensions,
    ]);

    // Handle real HTMLVideoElement lifecycle & metadata
    useEffect(() => {
      if (media.kind !== 'video' || !videoEl) return;
      videoEl.loop = true;
      videoEl.muted = true;
      videoEl.playsInline = true;

      const onMeta = () => {
        if (Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
          setDuration(videoEl.duration);
        }
      };
      onMeta();
      videoEl.addEventListener('loadedmetadata', onMeta);
      if (isPlaying) {
        videoEl.play().catch(() => {});
      } else {
        videoEl.pause();
      }
      return () => {
        videoEl.removeEventListener('loadedmetadata', onMeta);
      };
    }, [media.kind, videoEl, isPlaying]);

    // Real-time motion & video rAF loop
    useEffect(() => {
      if (!isMotion) return;

      if (media.kind === 'motion' && !motionCanvasRef.current) {
        motionCanvasRef.current = document.createElement('canvas');
      }

      const { w, h } = getRenderDimensions();
      if (motionCanvasRef.current) {
        motionCanvasRef.current.width = w;
        motionCanvasRef.current.height = h;
      }

      let rafId = 0;
      let lastFrameTick = performance.now();
      let lastClockTick = performance.now();
      let lastUiUpdate = performance.now();
      let framesCounted = 0;
      let latencyAcc = 0;

      const tick = (now: number) => {
        rafId = requestAnimationFrame(tick);

        const frameInterval = 1000 / targetFpsRef.current;
        const elapsedSinceFrame = now - lastFrameTick;

        // Render at target FPS when playing, or immediately when paused (for scrub / param tweaks)
        const shouldAdvance = isPlayingRef.current;
        if (shouldAdvance && elapsedSinceFrame < frameInterval * 0.92) {
          return;
        }

        const dt = Math.min(0.1, (now - lastClockTick) / 1000);
        lastClockTick = now;
        lastFrameTick = now;

        const canvas = canvasRef.current;
        const pipeline = pipelineRef.current;
        if (!canvas || !pipeline) return;

        let source: CanvasImageSource | null = null;
        if (media.kind === 'motion') {
          if (shouldAdvance) {
            currentTimeRef.current =
              (currentTimeRef.current + dt) % SAMPLE_MOTION_DURATION;
          }
          const mCanvas = motionCanvasRef.current!;
          const mCtx = mCanvas.getContext('2d');
          if (mCtx) {
            renderSampleMotionFrame(mCtx, w, h, currentTimeRef.current);
            source = mCanvas;
          }
        } else if (media.kind === 'video' && videoEl && videoEl.readyState >= 2) {
          currentTimeRef.current = videoEl.currentTime;
          source = videoEl;
        }

        if (source) {
          const res = pipeline.renderFrame(
            source,
            canvas,
            w,
            h,
            paramsRef.current,
            showOriginalRef.current
          );
          framesCounted++;
          latencyAcc += res.latencyMs;
        }

        if (now - lastUiUpdate >= 350) {
          const secs = (now - lastUiUpdate) / 1000;
          const measuredFps = shouldAdvance ? Math.round(framesCounted / secs) : 0;
          const avgLatency = framesCounted > 0 ? latencyAcc / framesCounted : 0;
          setMetrics({ fps: measuredFps, latencyMs: avgLatency });
          setCurrentTime(currentTimeRef.current);
          framesCounted = 0;
          latencyAcc = 0;
          lastUiUpdate = now;
        }
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }, [isMotion, media.kind, videoEl, getRenderDimensions]);

    // Trigger immediate frame render when paused & user tweaks parameters on video/motion
    useEffect(() => {
      if (!isMotion || isPlaying || !canvasRef.current || !pipelineRef.current) return;
      const { w, h } = getRenderDimensions();
      if (media.kind === 'motion' && motionCanvasRef.current) {
        const mCtx = motionCanvasRef.current.getContext('2d');
        if (mCtx) {
          renderSampleMotionFrame(mCtx, w, h, currentTimeRef.current);
          pipelineRef.current.renderFrame(
            motionCanvasRef.current,
            canvasRef.current,
            w,
            h,
            params,
            showOriginal
          );
        }
      } else if (media.kind === 'video' && videoEl && videoEl.readyState >= 2) {
        pipelineRef.current.renderFrame(
          videoEl,
          canvasRef.current,
          w,
          h,
          params,
          showOriginal
        );
      }
    }, [
      isMotion,
      isPlaying,
      media.kind,
      videoEl,
      params,
      showOriginal,
      activeGradientId,
      customStops,
      getRenderDimensions,
    ]);

    const handleScrub = (nextSec: number) => {
      currentTimeRef.current = nextSec;
      setCurrentTime(nextSec);
      if (media.kind === 'video' && videoEl) {
        videoEl.currentTime = nextSec;
      }
      if (!isPlaying && canvasRef.current && pipelineRef.current) {
        const { w, h } = getRenderDimensions();
        if (media.kind === 'motion' && motionCanvasRef.current) {
          const mCtx = motionCanvasRef.current.getContext('2d');
          if (mCtx) {
            renderSampleMotionFrame(mCtx, w, h, nextSec);
            pipelineRef.current.renderFrame(
              motionCanvasRef.current,
              canvasRef.current,
              w,
              h,
              paramsRef.current,
              showOriginalRef.current
            );
          }
        }
      }
    };

    const triggerDownload = (blob: Blob, ext: string) => {
      const baseName = media.name.replace(/\.[^.]+$/, '') || 'dithering';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dithering-${baseName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const exportPng = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.toBlob((blob) => {
        if (!blob) {
          onNotify('Não foi possível gerar o arquivo PNG.');
          return;
        }
        triggerDownload(blob, 'png');
        onNotify('Imagem PNG salva.');
      }, 'image/png');
    }, [media.name, onNotify]);

    const exportVideo = useCallback(
      async (onProgress: (p: number) => void) => {
        const canvas = canvasRef.current;
        if (!canvas || typeof MediaRecorder === 'undefined') {
          onNotify('Gravação de vídeo não suportada neste navegador.');
          return;
        }

        const clipSeconds = Math.max(2, Math.min(duration || 6, 8));
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';

        if (media.kind === 'video' && videoEl) {
          videoEl.currentTime = 0;
          await videoEl.play().catch(() => {});
        } else {
          currentTimeRef.current = 0;
        }
        setIsPlaying(true);

        const stream = canvas.captureStream(targetFpsRef.current);
        const recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: 6_000_000,
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        await new Promise<void>((resolve) => {
          const startedAt = performance.now();
          const timer = window.setInterval(() => {
            const elapsed = (performance.now() - startedAt) / 1000;
            onProgress(Math.min(1, elapsed / clipSeconds));
            if (elapsed >= clipSeconds) {
              window.clearInterval(timer);
              if (recorder.state !== 'inactive') recorder.stop();
            }
          }, 100);

          recorder.onstop = () => {
            window.clearInterval(timer);
            onProgress(1);
            const blob = new Blob(chunks, { type: 'video/webm' });
            triggerDownload(blob, 'webm');
            onNotify('Vídeo WebM exportado.');
            resolve();
          };

          recorder.start(200);
        });
      },
      [duration, media.kind, media.name, onNotify, videoEl]
    );

    useImperativeHandle(
      ref,
      () => ({
        exportPng,
        exportVideo,
      }),
      [exportPng, exportVideo]
    );

    const formatTime = (sec: number) => {
      const s = Math.max(0, Math.floor(sec));
      const m = Math.floor(s / 60);
      const rem = s % 60;
      return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    };

    return (
      <div className="flex-1 flex flex-col lg:flex-row lg:min-h-0 lg:overflow-hidden">
        {/* Main Viewport Stage */}
        <main className="flex-1 flex flex-col min-w-0 lg:min-h-0 bg-[#0A0A0C]">
          <div className="flex-1 flex items-center justify-center p-3 sm:p-6 min-h-[280px] lg:min-h-0 overflow-hidden">
            <div
              data-testid="canvas-stage"
              data-playing={isMotion ? String(isPlaying) : 'static'}
              className="relative max-w-full max-h-full flex items-center justify-center rounded-xl border border-[#232329] bg-[#060608] overflow-hidden"
            >
              <canvas
                ref={canvasRef}
                data-testid="dither-canvas"
                aria-label="Resultado do dithering em tempo real"
                className="block max-w-full max-h-[50vh] lg:max-h-[calc(100vh-12.5rem)] w-auto h-auto object-contain"
                style={{ imageRendering: 'pixelated' }}
              />
            </div>
          </div>

          {/* Essential Bottom Action & Transport Bar */}
          <div className="shrink-0 border-t border-[#232329] bg-[#0D0D10] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowOriginal((v) => !v)}
                aria-pressed={showOriginal}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28] ${
                  showOriginal
                    ? 'border-[#FF4F28] bg-[#1D1615] text-[#F4F4F5]'
                    : 'border-[#232329] bg-[#151519] text-[#D4D4D8] hover:border-[#34343D]'
                }`}
              >
                {showOriginal ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{showOriginal ? 'Mostrando original' : 'Comparar original'}</span>
              </button>

              {isMotion && (
                <button
                  type="button"
                  onClick={exportPng}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#232329] bg-[#151519] text-xs font-medium text-[#D4D4D8] hover:border-[#34343D] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salvar quadro</span>
                </button>
              )}

              <span className="hidden sm:inline font-mono text-[11px] text-[#7E7E8A]">
                {media.width} × {media.height} px
              </span>
            </div>

            {/* Video / Motion Transport Controls */}
            {isMotion && (
              <div className="flex items-center gap-3 flex-1 sm:flex-initial justify-end min-w-0">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  aria-label={isPlaying ? 'Pausar vídeo' : 'Reproduzir vídeo'}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#232329] bg-[#151519] text-[#F4F4F5] hover:border-[#34343D] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>

                <div className="flex items-center gap-2 min-w-[120px] sm:w-36">
                  <input
                    type="range"
                    aria-label="Linha do tempo do vídeo"
                    min={0}
                    max={duration || 8}
                    step={0.05}
                    value={Math.min(currentTime, duration || 8)}
                    onChange={(e) => handleScrub(parseFloat(e.target.value))}
                    className="studio-slider"
                  />
                  <span className="font-mono text-[11px] text-[#9E9EA9] shrink-0">
                    {formatTime(currentTime)}
                  </span>
                </div>

                {/* Target FPS Selector */}
                <div
                  role="group"
                  aria-label="Taxa de quadros alvo"
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#151519] border border-[#232329] shrink-0"
                >
                  {([24, 30, 60] as const).map((fpsOption) => (
                    <button
                      key={fpsOption}
                      type="button"
                      onClick={() => setTargetFps(fpsOption)}
                      className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        targetFps === fpsOption
                          ? 'bg-[#27272E] text-[#F4F4F5] font-medium'
                          : 'text-[#8E8E99] hover:text-[#D4D4D8]'
                      }`}
                    >
                      {fpsOption}
                    </button>
                  ))}
                </div>

                {/* Real measured FPS & processing latency */}
                <span className="hidden md:inline font-mono text-[11px] text-[#8E8E99] whitespace-nowrap shrink-0">
                  {metrics.fps} fps · {metrics.latencyMs.toFixed(1)} ms
                </span>
              </div>
            )}

            {!isMotion && (
              <span className="font-mono text-[11px] text-[#8E8E99] whitespace-nowrap">
                {metrics.latencyMs.toFixed(1)} ms
              </span>
            )}
          </div>
        </main>

        {/* Right Control Panel */}
        <ControlPanel
          params={params}
          activePresetId={activePresetId}
          activeGradientId={activeGradientId}
          customStops={customStops}
          analysis={analysis}
          onSelectPreset={onSelectPreset}
          onSelectGradient={onSelectGradient}
          onUpdateCustomStops={onUpdateCustomStops}
          onUpdateParams={onUpdateParams}
          onRunSmartAuto={onRunSmartAuto}
        />
      </div>
    );
  }
);
