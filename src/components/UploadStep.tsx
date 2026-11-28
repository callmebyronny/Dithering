import { Film, Image as ImageIcon, Upload } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';

export const SAMPLE_IMAGE_URL = '/src/assets/images/sample_editorial_sculpture_1795860217678.jpg';

interface UploadStepProps {
  onSelectFile: (file: File) => void;
  onSelectSampleImage: () => void;
  onSelectSampleMotion: () => void;
  errorMessage: string | null;
}

export function UploadStep({
  onSelectFile,
  onSelectSampleImage,
  onSelectSampleMotion,
  errorMessage,
}: UploadStepProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return;
      onSelectFile(files[0]);
    },
    [onSelectFile]
  );

  return (
    <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-xl">
        <div className="text-center mb-8">
          <h1
            className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#F4F4F5] mb-3"
            style={{ textWrap: 'balance' }}
          >
            Dithering em tempo real para imagens e vídeos
          </h1>
          <p className="text-sm sm:text-base text-[#9E9EA9] max-w-md mx-auto leading-relaxed">
            Envie uma foto ou clipe para aplicar a trama ideal automaticamente e ajustar cores e parâmetros ao vivo.
          </p>
        </div>

        {/* Minimal Drag & Drop Surface */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`rounded-2xl border transition-colors p-8 sm:p-12 text-center bg-[#121215] ${
            isDragging
              ? 'border-[#FF4F28] bg-[#181517]'
              : 'border-[#232329] hover:border-[#34343D]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="image/*,video/*"
            aria-label="Selecionar imagem ou vídeo"
            className="sr-only"
            onChange={(e) => handleFiles(e.target.files)}
          />

          <div className="w-11 h-11 rounded-xl bg-[#1C1C21] border border-[#2B2B33] flex items-center justify-center mx-auto mb-5 text-[#F4F4F5]">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>

          <p className="text-base font-medium text-[#F4F4F5] mb-1.5">
            Arraste uma imagem ou vídeo aqui
          </p>
          <p className="text-xs text-[#8E8E99] mb-6">
            PNG, JPG, WebP, GIF, MP4 ou WebM · Processamento local no navegador
          </p>

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center justify-center px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#F4F4F5] text-[#0A0A0C] hover:bg-white transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
          >
            Selecionar arquivo
          </button>

          {errorMessage && (
            <p role="alert" className="mt-4 text-xs text-[#F87171]">
              {errorMessage}
            </p>
          )}
        </div>

        {/* Clean Sample Media Triggers */}
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={onSelectSampleImage}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-[#232329] bg-[#121215] hover:border-[#3A3A44] text-xs font-medium text-[#D4D4D8] hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
          >
            <ImageIcon className="w-4 h-4 text-[#9E9EA9]" aria-hidden="true" />
            <span>Testar com foto de exemplo</span>
          </button>

          <button
            type="button"
            onClick={onSelectSampleMotion}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-[#232329] bg-[#121215] hover:border-[#3A3A44] text-xs font-medium text-[#D4D4D8] hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
          >
            <Film className="w-4 h-4 text-[#9E9EA9]" aria-hidden="true" />
            <span>Testar com vídeo animado</span>
          </button>
        </div>
      </div>
    </main>
  );
}
