import { Check, Sparkles, Undo2 } from 'lucide-react';
import { presets, type TablePreset } from '../presets';
import { materials } from '../types';

interface StatusProps {
  active?: TablePreset;
  custom: boolean;
  disabled: boolean;
  onRestore?: () => void;
}

export function DesignStatus({ active, custom, disabled, onRestore }: StatusProps) {
  return (
    <div className="flex items-center justify-between min-h-5 text-xs text-gray-500" role="status">
      {active ? (
        <span className="font-medium text-blue-700">已应用 · {active.name}</span>
      ) : custom ? (
        <span>已自定义</span>
      ) : (
        <span>选择喜欢的设计，或直接描述你的想法。</span>
      )}
      {onRestore && (
        <button type="button" disabled={disabled} onClick={onRestore}
          className="inline-flex items-center gap-1 py-0.5 font-medium text-blue-600 hover:underline disabled:opacity-50">
          <Undo2 size={14} />恢复上个设计
        </button>
      )}
    </div>
  );
}

export function InspirationGallery({ onSelect, ...status }: StatusProps & { onSelect: (preset: TablePreset) => void }) {
  return (
    <section className="flex flex-col h-full" aria-label="设计灵感">
      <div className="mb-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800 mb-1">
          <Sparkles size={16} className="text-blue-500" />从一个灵感开始
        </h3>
        <DesignStatus {...status} />
      </div>
      <div className="overflow-y-auto scrollbar-thin space-y-2">
        {presets.map(preset => {
          const { tableLength, tableWidth, material } = preset.parameters;
          const selected = status.active?.id === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={selected}
              disabled={status.disabled}
              onClick={() => onSelect(preset)}
              className={`flex w-full h-16 [@media(max-height:728px)]:h-[60px] items-center text-left rounded-xl border pr-3 gap-3 transition-colors
                focus-visible:outline-offset-[-3px] focus-visible:outline-blue-600 disabled:opacity-60 ${selected
                  ? 'border-blue-500 bg-blue-50'
                  : 'border-gray-200 bg-white hover:bg-gray-50 hover:border-blue-300'}`}
            >
              <img src={`${import.meta.env.BASE_URL}presets/${preset.thumbnail}`} alt="" width={93} height={62}
                className="h-full w-auto rounded-l-[11px] object-contain" />
              <span className="flex-1">
                <span className="flex items-baseline gap-2">
                  <span className={`text-sm font-semibold ${selected ? 'text-blue-700' : 'text-gray-800'}`}>
                    {preset.name}
                  </span>
                  <span className="text-[11px] text-gray-500">{preset.englishName}</span>
                </span>
                <span className="mt-1 block text-xs text-gray-500">
                  {materials[material]} · {tableLength} × {tableWidth} cm
                </span>
              </span>
              {selected && (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-500 text-white">
                  <Check size={13} strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
