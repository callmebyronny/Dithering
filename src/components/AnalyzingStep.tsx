import { Sparkles } from 'lucide-react';
import type { MediaAnalysis } from '../dither/types';

interface AnalyzingStepProps {
  mediaName: string;
  analysis: MediaAnalysis | null;
}

export function AnalyzingStep({ mediaName, analysis }: AnalyzingStepProps) {
  return (
    <main className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#232329] bg-[#121215] p-8 text-center">
        <div className="w-10 h-10 rounded-xl bg-[#1C1C21] border border-[#2B2B33] flex items-center justify-center mx-auto mb-5 text-[#FF4F28]">
          <Sparkles className="w-5 h-5" aria-hidden="true" />
        </div>

        <h2 className="text-lg font-semibold text-[#F4F4F5] mb-1.5">
          Aplicando dithering inteligente
        </h2>
        <p className="text-xs text-[#9E9EA9] truncate mb-6">{mediaName}</p>

        <div className="w-full h-1 bg-[#232329] rounded-full overflow-hidden mb-5">
          <div className="h-full bg-[#FF4F28] w-2/3 animate-pulse rounded-full" />
        </div>

        {analysis ? (
          <p className="text-xs text-[#D4D4D8] leading-relaxed">{analysis.reason}</p>
        ) : (
          <p className="text-xs text-[#9E9EA9]">
            Analisando luminância, contraste e densidade de bordas...
          </p>
        )}
      </div>
    </main>
  );
}
