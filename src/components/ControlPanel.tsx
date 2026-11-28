import { RotateCcw, Sparkles } from 'lucide-react';
import {
  ALGORITHM_OPTIONS,
  DITHER_PRESETS,
  GRADIENT_MAPS,
  getGradientCss,
  hexToRgb,
  rgbToHex,
} from '../dither/presets';
import type { DitherAlgorithm, DitherParams, MediaAnalysis, RgbColor } from '../dither/types';

interface ControlPanelProps {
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
}

export function ControlPanel({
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
}: ControlPanelProps) {
  return (
    <aside
      aria-label="Painel de controle de dithering"
      className="w-full lg:w-[348px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#232329] bg-[#111114] p-4 overflow-y-auto flex flex-col gap-3.5"
    >
      {/* Smart Re-apply Row */}
      <div className="pb-3 border-b border-[#232329]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-[#F4F4F5]">Configuração do efeito</h2>
          <button
            type="button"
            onClick={onRunSmartAuto}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#2B2B33] bg-[#18181D] hover:border-[#FF4F28] text-[11px] font-medium text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28]"
            title="Reaplicar ajuste automático inteligente"
          >
            <Sparkles className="w-3 h-3 text-[#FF4F28]" aria-hidden="true" />
            <span>Auto</span>
          </button>
        </div>
        {analysis && (
          <p className="text-[11px] text-[#8E8E99] mt-1 leading-snug">{analysis.reason}</p>
        )}
      </div>

      {/* 1. Presets */}
      <section aria-labelledby="section-presets">
        <h3 id="section-presets" className="text-xs font-medium text-[#A1A1AA] mb-2">
          Presets
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          {DITHER_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`text-left px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28] ${
                  active
                    ? 'border-[#FF4F28] bg-[#1D1615] text-[#F4F4F5] font-medium'
                    : 'border-[#232329] bg-[#16161A] text-[#C4C4CC] hover:border-[#34343D] hover:text-white'
                }`}
              >
                <span className="block truncate">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Gradient Maps */}
      <section aria-labelledby="section-gradients" className="pt-3 border-t border-[#232329]">
        <div className="flex items-center justify-between mb-2">
          <h3 id="section-gradients" className="text-xs font-medium text-[#A1A1AA]">
            Gradient Maps
          </h3>
          <span className="text-[11px] text-[#7E7E8A]">
            {activeGradientId === 'custom'
              ? 'Personalizado'
              : GRADIENT_MAPS.find((g) => g.id === activeGradientId)?.name}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 mb-2">
          {GRADIENT_MAPS.map((map) => {
            const active = activeGradientId === map.id;
            return (
              <button
                key={map.id}
                type="button"
                onClick={() => onSelectGradient(map.id)}
                aria-label={`Gradient map ${map.name}`}
                title={map.name}
                className={`group p-1 rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28] ${
                  active
                    ? 'border-[#FF4F28] bg-[#1D1615]'
                    : 'border-[#232329] bg-[#16161A] hover:border-[#34343D]'
                }`}
              >
                <span
                  className="block h-4 w-full rounded"
                  style={{ background: getGradientCss(map.stops) }}
                />
              </button>
            );
          })}
        </div>

        {/* Custom Dual Color Pickers */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[#232329] bg-[#16161A]">
          <span className="text-[11px] text-[#A1A1AA]">Personalizar cores</span>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#D4D4D8] cursor-pointer">
              <span>Sombra</span>
              <input
                type="color"
                aria-label="Cor das sombras"
                value={rgbToHex(customStops[0])}
                onChange={(e) =>
                  onUpdateCustomStops([hexToRgb(e.target.value), customStops[1]])
                }
                className="w-5 h-5 rounded border border-[#34343D] bg-transparent cursor-pointer p-0"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#D4D4D8] cursor-pointer">
              <span>Luz</span>
              <input
                type="color"
                aria-label="Cor das luzes"
                value={rgbToHex(customStops[1])}
                onChange={(e) =>
                  onUpdateCustomStops([customStops[0], hexToRgb(e.target.value)])
                }
                className="w-5 h-5 rounded border border-[#34343D] bg-transparent cursor-pointer p-0"
              />
            </label>
          </div>
        </div>
      </section>

      {/* 3. Parameters */}
      <section aria-labelledby="section-params" className="pt-3 border-t border-[#232329] flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 id="section-params" className="text-xs font-medium text-[#A1A1AA]">
            Parâmetros
          </h3>
          <button
            type="button"
            onClick={() =>
              onUpdateParams({
                contrast: 10,
                brightness: 0,
                threshold: 0,
                ditherAmount: 1,
                pixelSize: 2,
                levels: 2,
                invert: false,
              })
            }
            className="inline-flex items-center gap-1 text-[11px] text-[#8E8E99] hover:text-[#F4F4F5] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Resetar</span>
          </button>
        </div>

        {/* Algorithm Select */}
        <div>
          <label htmlFor="algo-select" className="block text-[11px] text-[#9E9EA9] mb-1">
            Algoritmo de trama
          </label>
          <select
            id="algo-select"
            value={params.algorithm}
            onChange={(e) => onUpdateParams({ algorithm: e.target.value as DitherAlgorithm })}
            className="w-full px-2.5 py-1.5 rounded-lg border border-[#232329] bg-[#16161A] text-xs text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28] cursor-pointer"
          >
            {ALGORITHM_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Sliders */}
        <SliderField
          id="param-pixel-size"
          label="Escala de pixel"
          valueDisplay={`${params.pixelSize} px`}
          min={1}
          max={10}
          step={1}
          value={params.pixelSize}
          onChange={(v) => onUpdateParams({ pixelSize: v })}
        />

        <SliderField
          id="param-contrast"
          label="Contraste"
          valueDisplay={`${params.contrast > 0 ? '+' : ''}${params.contrast}`}
          min={-50}
          max={80}
          step={1}
          value={params.contrast}
          onChange={(v) => onUpdateParams({ contrast: v })}
        />

        <SliderField
          id="param-brightness"
          label="Brilho"
          valueDisplay={`${params.brightness > 0 ? '+' : ''}${params.brightness}`}
          min={-50}
          max={50}
          step={1}
          value={params.brightness}
          onChange={(v) => onUpdateParams({ brightness: v })}
        />

        <SliderField
          id="param-dither-amount"
          label="Intensidade da trama"
          valueDisplay={`${Math.round(params.ditherAmount * 100)}%`}
          min={0}
          max={1.5}
          step={0.05}
          value={params.ditherAmount}
          onChange={(v) => onUpdateParams({ ditherAmount: v })}
        />

        <SliderField
          id="param-levels"
          label="Níveis tonais"
          valueDisplay={`${params.levels}`}
          min={2}
          max={6}
          step={1}
          value={params.levels}
          onChange={(v) => onUpdateParams({ levels: v })}
        />

        {/* Invert Switch */}
        <div className="flex items-center justify-between pt-1">
          <label htmlFor="param-invert" className="text-xs text-[#D4D4D8] cursor-pointer">
            Inverter tons
          </label>
          <button
            id="param-invert"
            type="button"
            role="switch"
            aria-checked={params.invert}
            onClick={() => onUpdateParams({ invert: !params.invert })}
            className={`w-9 h-5 rounded-full transition-colors p-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF4F28] ${
              params.invert ? 'bg-[#FF4F28]' : 'bg-[#27272E]'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                params.invert ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>
    </aside>
  );
}

interface SliderFieldProps {
  id: string;
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

function SliderField({
  id,
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  onChange,
}: SliderFieldProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="text-[11px] text-[#9E9EA9]">
          {label}
        </label>
        <span className="font-mono text-[11px] text-[#F4F4F5]">{valueDisplay}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
}
