import { useRef, useState, type PointerEvent } from 'react';
import { guideFor, heightBands, sliderPosition, sliderValue } from '../parameterGuides';
import { dimensions, type Dimension } from '../types';

interface SliderProps {
  field: Dimension;
  value: number;
  onChange: (field: Dimension, value: number) => void;
  onSliding: (sliding: boolean) => void;
}

interface Grip {
  id: number;
  left: number;
  width: number;
  offset: number;
}

export function ParameterSlider({ field, value, onChange, onSliding }: SliderProps) {
  const [name, min, max, step, unit] = dimensions[field];
  const hint = guideFor(field, value);
  const text = value + (unit === 'cm' ? ' cm' : unit);
  const track = useRef<HTMLDivElement>(null);
  const grip = useRef<Grip>();
  const [pointer, setPointer] = useState<number | null>(null);
  const [settling, setSettling] = useState(false);
  const position = sliderPosition(field, value);
  const progress = (pointer ?? position) * 100 + '%';

  function move(event: PointerEvent<HTMLInputElement>, continuous: boolean) {
    const drag = grip.current;
    if (!drag || drag.id !== event.pointerId) return;
    const raw = (event.clientX - drag.left - drag.offset) / drag.width;
    const fraction = Math.max(0, Math.min(1, raw));
    // 只有手柄跟随连续坐标。模型、价格与持久化数据始终使用合法步长。
    if (continuous) setPointer(fraction);
    const next = sliderValue(field, fraction);
    if (next !== value) onChange(field, next);
  }

  function start(event: PointerEvent<HTMLInputElement>) {
    if (event.button !== 0 || !event.isPrimary || !track.current) return;
    event.preventDefault();
    const { left, width } = track.current.getBoundingClientRect();
    if (!width) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    // 抓住手柄边缘时保留落点，避免按下瞬间跳动。
    const distance = event.clientX - (left + width * position);
    grip.current = { id: event.pointerId, left, width, offset: Math.abs(distance) <= 7 ? distance : 0 };
    setSettling(false);
    onSliding(true);
    move(event, false);
  }

  function finish(event: PointerEvent<HTMLInputElement>) {
    if (grip.current?.id !== event.pointerId) return;
    if (event.type === 'pointerup') move(event, false);
    grip.current = undefined;
    setSettling(pointer !== null);
    setPointer(null);
    onSliding(false);
  }

  return (
    <div className="parameter-row">
      <div className="flex items-center justify-between text-sm leading-5">
        <label htmlFor={field} className="font-medium text-slate-700">
          {name.replace(/^(桌子|桌面|桌腿)/, '')}
        </label>
        <span className="flex items-baseline gap-2 tabular-nums">
          {hint && <span key={hint} className="parameter-hint text-xs text-slate-500">{hint} ·</span>}
          <span className="font-semibold text-blue-600">{text}</span>
        </span>
      </div>
      <div className="parameter-control" data-moving={pointer !== null} data-settling={settling}>
        <div ref={track} className="parameter-track" aria-hidden="true">
          {field === 'legHeight' && heightBands.map(band => (
            <span className="height-band" key={band.label} data-active={hint === band.label}
              style={{
                left: sliderPosition(field, band.from) * 100 + '%',
                right: (1 - sliderPosition(field, band.to)) * 100 + '%',
              }} />
          ))}
          <span className="parameter-fill" style={{ width: progress }} />
          <span className="parameter-thumb" style={{ left: progress }} />
        </div>
        <input id={field} type="range" min={min} max={max} step={step} value={value}
          aria-label={name} aria-valuetext={hint ? `${hint}，${text}` : text}
          onPointerDown={start} onPointerMove={event => move(event, true)}
          onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
          onChange={event => onChange(field, event.currentTarget.valueAsNumber)}
        />
      </div>
    </div>
  );
}
