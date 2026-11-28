import { ArrowLeft, Download, Loader2 } from 'lucide-react';
import type { MediaKind } from '../dither/types';

export type AppStep = 'upload' | 'analyzing' | 'studio';

interface TopBarProps {
  step: AppStep;
  mediaKind: MediaKind | null;
  isExporting: boolean;
  exportProgress: number;
  onResetToUpload: () => void;
  onExport: () => void;
}

export function TopBar({
  step,
  mediaKind,
  isExporting,
  exportProgress,
  onResetToUpload,
  onExport,
}: TopBarProps) {
  const isMotion = mediaKind === 'video' || mediaKind === 'motion';

  return (
    <header className="h-14 shrink-0 border-b border-[#232329] bg-[#0A0A0C] px-4 sm:px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Brand wordmark (single element) */}
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          if (step !== 'upload') onResetToUpload();
        }}
        className="text-lg font-bold tracking-tight text-[#F4F4F5] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28] rounded"
      >
        Dithering
      </a>

      {/* Zone 2: Minimal step state or return action */}
      <nav aria-label="Etapas do fluxo" className="hidden sm:flex items-center gap-3 text-xs text-[#9E9EA9]">
        <span className={step === 'upload' ? 'text-[#F4F4F5] font-medium' : ''}>
          1. Enviar mídia
        </span>
        <span aria-hidden="true">·</span>
        <span className={step === 'analyzing' ? 'text-[#F4F4F5] font-medium' : ''}>
          2. Ajuste inteligente
        </span>
        <span aria-hidden="true">·</span>
        <span className={step === 'studio' ? 'text-[#F4F4F5] font-medium' : ''}>
          3. Resultado e controle
        </span>
      </nav>

      {/* Zone 3: Primary action */}
      <div className="flex items-center gap-3 shrink-0">
        {step === 'studio' && (
          <>
            <button
              type="button"
              onClick={onResetToUpload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Nova mídia</span>
            </button>
            <button
              type="button"
              onClick={onExport}
              disabled={isExporting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#F4F4F5] text-[#0A0A0C] hover:bg-white disabled:opacity-60 transition-colors rounded-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span className="font-mono">{Math.round(exportProgress * 100)}%</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isMotion ? 'Exportar vídeo' : 'Salvar imagem'}</span>
                </>
              )}
            </button>
          </>
        )}
      </div>
    </header>
  );
}
