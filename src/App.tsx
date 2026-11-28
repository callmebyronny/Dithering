import { useCallback, useEffect, useRef, useState } from 'react';
import { AnalyzingStep } from './components/AnalyzingStep';
import { StudioWorkspace, type StudioWorkspaceHandle } from './components/StudioWorkspace';
import { TopBar, type AppStep } from './components/TopBar';
import { SAMPLE_IMAGE_URL, UploadStep } from './components/UploadStep';
import { analyzeImageData } from './dither/analyze';
import { DITHER_PRESETS } from './dither/presets';
import type { DitherParams, LoadedMedia, MediaAnalysis, RgbColor } from './dither/types';
import { renderSampleMotionFrame } from './utils/sampleMotion';

export default function App() {
  const [step, setStep] = useState<AppStep>('upload');
  const [media, setMedia] = useState<LoadedMedia | null>(null);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [analysis, setAnalysis] = useState<MediaAnalysis | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [params, setParams] = useState<DitherParams>(DITHER_PRESETS[0].params);
  const [activePresetId, setActivePresetId] = useState<string | null>(DITHER_PRESETS[0].id);
  const [activeGradientId, setActiveGradientId] = useState<string>(DITHER_PRESETS[0].gradientMapId);
  const [customStops, setCustomStops] = useState<[RgbColor, RgbColor]>([
    [12, 12, 16],
    [245, 240, 225],
  ]);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const workspaceRef = useRef<StudioWorkspaceHandle>(null);
  const objectUrlRef = useRef<string | null>(null);
  const analyzeTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const cleanupCurrentMedia = useCallback(() => {
    if (analyzeTimerRef.current) {
      window.clearTimeout(analyzeTimerRef.current);
      analyzeTimerRef.current = null;
    }
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setImageEl(null);
    setVideoEl(null);
  }, [videoEl]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      if (analyzeTimerRef.current) window.clearTimeout(analyzeTimerRef.current);
    };
  }, []);

  const runAnalysisAndEnterStudio = useCallback(
    (
      source: CanvasImageSource,
      loaded: LoadedMedia,
      img: HTMLImageElement | null,
      vid: HTMLVideoElement | null
    ) => {
      // Sample pixels on a compact offscreen canvas for intelligent auto-tuning
      const sampleW = 160;
      const sampleH = Math.max(90, Math.round((loaded.height / loaded.width) * sampleW));
      const offscreen = document.createElement('canvas');
      offscreen.width = sampleW;
      offscreen.height = sampleH;
      const ctx = offscreen.getContext('2d');
      let computed: MediaAnalysis;

      if (ctx) {
        ctx.drawImage(source, 0, 0, sampleW, sampleH);
        const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
        computed = analyzeImageData(
          imgData.data,
          sampleW,
          sampleH,
          loaded.kind,
          loaded.width,
          loaded.height
        );
      } else {
        computed = analyzeImageData(
          new Uint8ClampedArray(0),
          0,
          0,
          loaded.kind,
          loaded.width,
          loaded.height
        );
      }

      setMedia(loaded);
      setImageEl(img);
      setVideoEl(vid);
      setAnalysis(computed);
      setParams(computed.recommendedParams);
      setActivePresetId(computed.recommendedPresetId);
      setActiveGradientId(computed.recommendedGradientId);
      setStep('analyzing');

      analyzeTimerRef.current = window.setTimeout(() => {
        setStep('studio');
      }, 480);
    },
    []
  );

  const loadImageUrl = useCallback(
    (url: string, name: string, isSample = false) => {
      setErrorMessage(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        runAnalysisAndEnterStudio(
          img,
          {
            kind: 'image',
            name,
            width: img.naturalWidth || 800,
            height: img.naturalHeight || 600,
            src: url,
            isSample,
          },
          img,
          null
        );
      };
      img.onerror = () => {
        setErrorMessage('Não foi possível carregar esta imagem. Tente outro arquivo.');
      };
      img.src = url;
    },
    [runAnalysisAndEnterStudio]
  );

  const loadVideoUrl = useCallback(
    (url: string, name: string) => {
      setErrorMessage(null);
      const vid = document.createElement('video');
      vid.muted = true;
      vid.loop = true;
      vid.playsInline = true;
      vid.preload = 'auto';

      const handleReady = () => {
        vid.removeEventListener('loadeddata', handleReady);
        vid.currentTime = 0;
        runAnalysisAndEnterStudio(
          vid,
          {
            kind: 'video',
            name,
            width: vid.videoWidth || 960,
            height: vid.videoHeight || 540,
            src: url,
          },
          null,
          vid
        );
      };

      vid.addEventListener('loadeddata', handleReady);
      vid.onerror = () => {
        setErrorMessage('Não foi possível reproduzir este vídeo no navegador.');
      };
      vid.src = url;
    },
    [runAnalysisAndEnterStudio]
  );

  const handleSelectFile = useCallback(
    (file: File) => {
      cleanupCurrentMedia();
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;

      if (file.type.startsWith('image/')) {
        loadImageUrl(url, file.name);
      } else if (file.type.startsWith('video/')) {
        loadVideoUrl(url, file.name);
      } else {
        URL.revokeObjectURL(url);
        objectUrlRef.current = null;
        setErrorMessage('Formato não suportado. Envie uma imagem ou vídeo.');
      }
    },
    [cleanupCurrentMedia, loadImageUrl, loadVideoUrl]
  );

  // Support Ctrl+V image paste on upload screen
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (step !== 'upload') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/') || item.type.startsWith('video/')) {
          const file = item.getAsFile();
          if (file) {
            handleSelectFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [step, handleSelectFile]);

  const handleSelectSampleImage = useCallback(() => {
    cleanupCurrentMedia();
    loadImageUrl(SAMPLE_IMAGE_URL, 'escultura-editorial.jpg', true);
  }, [cleanupCurrentMedia, loadImageUrl]);

  const handleSelectSampleMotion = useCallback(() => {
    cleanupCurrentMedia();
    const w = 800;
    const h = 450;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      renderSampleMotionFrame(ctx, w, h, 0.8);
    }
    runAnalysisAndEnterStudio(
      canvas,
      {
        kind: 'motion',
        name: 'esfera-cinetica.webm',
        width: w,
        height: h,
        isSample: true,
      },
      null,
      null
    );
  }, [cleanupCurrentMedia, runAnalysisAndEnterStudio]);

  const handleResetToUpload = useCallback(() => {
    cleanupCurrentMedia();
    setMedia(null);
    setAnalysis(null);
    setErrorMessage(null);
    setStep('upload');
  }, [cleanupCurrentMedia]);

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = DITHER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setActiveGradientId(preset.gradientMapId);
    setParams({ ...preset.params });
  }, []);

  const handleSelectGradient = useCallback((gradientId: string) => {
    setActiveGradientId(gradientId);
  }, []);

  const handleUpdateCustomStops = useCallback((stops: [RgbColor, RgbColor]) => {
    setCustomStops(stops);
    setActiveGradientId('custom');
  }, []);

  const handleUpdateParams = useCallback((patch: Partial<DitherParams>) => {
    setActivePresetId(null);
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleRunSmartAuto = useCallback(() => {
    if (!analysis) return;
    setParams({ ...analysis.recommendedParams });
    setActivePresetId(analysis.recommendedPresetId);
    setActiveGradientId(analysis.recommendedGradientId);
    showToast('Ajuste inteligente reaplicado.');
  }, [analysis, showToast]);

  const handleExport = useCallback(async () => {
    if (!workspaceRef.current || !media) return;
    if (media.kind === 'image') {
      workspaceRef.current.exportPng();
      return;
    }
    setIsExporting(true);
    setExportProgress(0);
    try {
      await workspaceRef.current.exportVideo((p) => setExportProgress(p));
    } finally {
      setIsExporting(false);
      setExportProgress(0);
    }
  }, [media]);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0A0A0C] text-[#F4F4F5] lg:overflow-hidden">
      <TopBar
        step={step}
        mediaKind={media?.kind ?? null}
        isExporting={isExporting}
        exportProgress={exportProgress}
        onResetToUpload={handleResetToUpload}
        onExport={handleExport}
      />

      {step === 'upload' && (
        <UploadStep
          onSelectFile={handleSelectFile}
          onSelectSampleImage={handleSelectSampleImage}
          onSelectSampleMotion={handleSelectSampleMotion}
          errorMessage={errorMessage}
        />
      )}

      {step === 'analyzing' && (
        <AnalyzingStep mediaName={media?.name ?? ''} analysis={analysis} />
      )}

      {step === 'studio' && media && (
        <StudioWorkspace
          ref={workspaceRef}
          media={media}
          imageEl={imageEl}
          videoEl={videoEl}
          params={params}
          activePresetId={activePresetId}
          activeGradientId={activeGradientId}
          customStops={customStops}
          analysis={analysis}
          onSelectPreset={handleSelectPreset}
          onSelectGradient={handleSelectGradient}
          onUpdateCustomStops={handleUpdateCustomStops}
          onUpdateParams={handleUpdateParams}
          onRunSmartAuto={handleRunSmartAuto}
          onNotify={showToast}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-[#1C1C22] border border-[#34343D] text-xs font-medium text-[#F4F4F5] shadow-lg pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
