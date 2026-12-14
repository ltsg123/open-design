import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { canvasTextPresets } from '../utils/canvasText';
import { ScreenOverlay } from './ScreenOverlay';
import { NumberField } from './TextStylePicker';

type Preset = keyof typeof canvasTextPresets;
const presets: { id: Preset; label: string; preview: number }[] = [
  { id: 'sm', label: 'Small', preview: 12 },
  { id: 'md', label: 'Medium', preview: 13 },
  { id: 'lg', label: 'Large', preview: 16 },
  { id: 'xl', label: 'Extra large', preview: 21 },
  { id: 'huge', label: 'Huge', preview: 26 },
];

interface NoteTextStylePickerProps {
  size: number;
  variant: 'Title' | 'Sticky';
  onSize: (px: number, preset?: Preset) => void;
  onConvert?: () => void;
  disabled?: boolean;
}

export function NoteTextStylePicker({ size, variant, onSize, onConvert, disabled }: NoteTextStylePickerProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'Theme' | 'Custom'>('Theme');
  const matched = presets.find(({ id }) => canvasTextPresets[id] === size);
  const label = matched?.label ?? `${size}px`;
  return (
    <span className="relative inline-flex">
      <button type="button" aria-label={`文字样式 ${label}`} aria-expanded={open} aria-haspopup="dialog" disabled={disabled}
        onClick={() => { setTab('Theme'); setOpen(!open); }}
        className={`h-7 px-2 rounded-lg border border-black/10 inline-flex items-center gap-1.5 text-[13px] cursor-pointer disabled:opacity-40 ${open ? 'bg-[#E8E8E6]' : 'hover:bg-[#F3F3F1]'}`}>
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-[#626260]" aria-hidden="true"><path d="M1 8h7m-3.5 0v8M8 4h11m-5.5 0v12" /></svg><span>{label}</span><ChevronDown size={12} />
      </button>
      {open && (
        <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={4} onClose={() => setOpen(false)}>
          <div role="dialog" aria-label="Text style" className="w-[240px] max-w-full rounded-xl border border-black/10 bg-white p-2 shadow-xl text-[13px]">
            <div role="tablist" aria-label="Source" className="flex gap-1 mb-2">
              {(['Theme', 'Custom'] as const).map(source => (
                <button key={source} role="tab" aria-selected={tab === source} onClick={() => setTab(source)}
                  className={`px-2 h-8 rounded-md hover:bg-[#F3F3F1] cursor-pointer ${tab === source ? 'text-[#191919] font-medium' : 'text-[#757573]'}`}>{source}</button>
              ))}
            </div>
            {tab === 'Theme' ? <>
              {onConvert && <div role="group" aria-label="Note style" className="grid grid-cols-2 p-px bg-[#F3F3F1] rounded-lg mb-2">
                {(['Sticky', 'Title'] as const).map(style => (
                  <button key={style} type="button" aria-pressed={variant === style} onClick={() => { if (variant !== style) onConvert(); }}
                    className={`h-7 rounded-[7px] cursor-pointer ${variant === style ? 'bg-white shadow-sm' : 'hover:bg-black/5'}`}>{style}</button>
                ))}
              </div>}
              {presets.map(({ id, label: name, preview }) => (
                <button key={id} type="button" aria-pressed={matched?.id === id} onClick={() => onSize(canvasTextPresets[id], id)}
                  className="w-full min-h-8 flex items-baseline gap-1.5 rounded-md px-2.5 py-1.5 text-left hover:bg-[#F3F3F1] cursor-pointer">
                  <strong style={{ fontSize: preview, lineHeight: 1.15 }}>{name}</strong><span className="text-[#70706F]">{canvasTextPresets[id]}px</span>
                  {matched?.id === id && <Check size={17} className="ml-auto self-center text-[#397BC4]" />}
                </button>
              ))}
            </> : <NumberField label="Size" value={String(size)} min={1} unit="px" onChange={value => { if (value) onSize(Number(value)); }} />}
          </div>
        </ScreenOverlay>
      )}
    </span>
  );
}
