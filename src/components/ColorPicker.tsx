import { t } from '../i18n';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Check, Pipette, X } from 'lucide-react';
import type { TextContrast, ThemeColors } from '../types/design';
import { CanvasTheme } from './CanvasTheme';
import { ScreenOverlay } from './ScreenOverlay';

const checker = 'repeating-conic-gradient(#d2d2d2 0% 25%, white 0% 50%) 0 / 8px 8px';
const clamp = (n: number, max = 1) => Math.min(max, Math.max(0, n));
type Color = { h: number; s: number; v: number; a: number };

function readHex(value: string) {
  const digits = value.trim().replace(/^#/, '');
  if (!/^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(digits)) return null;
  const full = digits.length < 5 ? Array.from(digits, c => c + c).join('') : digits;
  return '#' + full.toUpperCase();
}

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const opacity = (hex: string) => hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;

function fromHex(hex: string): Color {
  const [r, g, b] = rgb(hex);
  const v = Math.max(r, g, b), delta = v - Math.min(r, g, b);
  const sector = !delta ? 0 : v === r ? (g - b) / delta : v === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: (sector * 60 + 360) % 360, s: v ? delta / v : 0, v, a: opacity(hex) };
}

function contrastHint(color: string, context: TextContrast | null) {
  if (!context) return <div role="status" className="mt-2 text-[#73501B]">{t("Check contrast manually")}</div>;
  const paint = (base: number[], layer: string) => {
    const a = opacity(layer);
    return rgb(layer).map((c, i) => c * a + base[i] * (1 - a));
  };
  const luminance = (channels: number[]) => {
    const [r, g, b] = channels.map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  // Transparent frames sit on the white artboard. Composite before linearizing.
  const paper = context.backgrounds.reduceRight(paint, [1, 1, 1]);
  const bg = luminance(paper), fg = luminance(paint(paper, color));
  const ratio = (Math.max(bg, fg) + .05) / (Math.min(bg, fg) + .05);
  const target = context.large ? 3 : 4.5;
  const sufficient = ratio >= target;
  // Never round a borderline result up to the threshold.
  const display = (Math.floor(ratio * 100) / 100).toFixed(2);
  return <div role="status" title={`WCAG AA ≥ ${target}:1`} className={`mt-2 tabular-nums ${sufficient ? 'text-[#386444]' : 'text-[#9D4329]'}`}>
    {sufficient ? t("Contrast {0}:1 · Sufficient", display) : t("Contrast {0}:1 · Insufficient", display)}
  </div>;
}

function toHex({ h, s, v, a }: Color) {
  const bytes = [5, 3, 1].map(n => {
    const k = (n + h / 60) % 6;
    return v * (1 - s * clamp(Math.min(k, 4 - k)));
  });
  if (a < 1) bytes.push(a);
  return '#' + bytes.map(n => Math.round(n * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

type EyeDropperConstructor = new () => { open: () => Promise<{ sRGBHex: string }> };

export const ColorPicker: React.FC<{
  value: string;
  onChange: (color: string) => void;
  label?: string;
  category?: keyof ThemeColors;
  options?: string[];
  showLabel?: boolean;
  fullWidth?: boolean;
  disabled?: boolean;
  mixed?: boolean;
  emptyOutline?: boolean;
  contrast?: TextContrast | null;
}> = ({ value, onChange, label = t("Color"), category = 'fill', options, showLabel = false, fullWidth = false, disabled, mixed, emptyOutline, contrast }) => {
  const theme = useContext(CanvasTheme).colors;
  const selected = readHex(value) || (value === 'transparent' ? '#00000000' : null);
  const outline = emptyOutline && (!selected || (selected.length === 9 && selected.endsWith('00')));
  const colors = Array.from(new Set([...(options || theme[category]), ...(selected && !mixed ? [selected] : [])].map(readHex).filter((c): c is string => !!c)));
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'theme' | 'custom'>('theme');
  const [color, setColor] = useState(() => fromHex(selected || '#000000'));
  const hex = toHex(color).slice(0, 7);
  const [draft, setDraft] = useState(hex);
  const [alpha, setAlpha] = useState('100');
  const picker = (window as Window & { EyeDropper?: EyeDropperConstructor }).EyeDropper;
  const inputRef = useRef<HTMLInputElement>(null);
  const sync = (next: Color) => {
    setColor(next);
    setDraft(toHex(next).slice(0, 7));
    setAlpha(String(Math.round(next.a * 100)));
  };
  // Frame edits echo asynchronously. Keep local HSV precision for those echoes,
  // but refresh the open controls when history or another editor changes the color.
  const sent = useRef<string[]>([]);
  useEffect(() => {
    if (!open) { sent.current = []; return; }
    const i = selected ? sent.current.indexOf(selected) : -1;
    if (i >= 0) { sent.current.splice(0, i + 1); return; }
    sent.current = [];
    sync(fromHex(selected || '#000000'));
  }, [open, selected]);
  const change = (next: Color) => {
    sync(next);
    const value = toHex(next);
    if (value === (sent.current.at(-1) || (!mixed && selected))) return;
    sent.current.push(value);
    onChange(value);
  };
  const acceptHex = () => {
    const next = readHex(draft);
    if (next) {
      const hsv = fromHex(next);
      change({ ...hsv, a: next.length === 9 ? hsv.a : color.a });
    } else setDraft(hex);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    change({ ...color, s: clamp((e.clientX - r.left) / r.width), v: 1 - clamp((e.clientY - r.top) / r.height) });
  };
  const text = mixed ? t("Mixed") : selected || t("None");
  return <span className={`relative inline-flex ${fullWidth ? 'w-full' : ''}`}>
    <button type="button" title={label} aria-label={showLabel ? `${label}: ${text}` : label} aria-haspopup="dialog" aria-expanded={open} disabled={disabled}
      onClick={() => { if (!open) { sync(fromHex(selected || '#000000')); setTab('theme'); } setOpen(!open); }}
      className={`${showLabel ? 'h-7 px-2 gap-1.5 bg-[#F3F3F1]' : 'w-7 h-7 justify-center'} ${fullWidth ? 'w-full' : ''} inline-flex items-center rounded-md hover:bg-[#ECECEA] cursor-pointer disabled:opacity-40`}>
      <span className={`w-5 h-5 shrink-0 rounded-[4px] border ${outline ? 'border-dashed border-black/25' : 'border-black/15'}`}
        style={{ background: outline ? '#fff' : selected ? `linear-gradient(${selected},${selected}), ${checker}` : checker }} />
      {showLabel && <span className="font-mono-code text-[11px] truncate">{text}</span>}
    </button>
    {open && <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={6} onClose={() => setOpen(false)}>
      <div role="dialog" aria-label={label} className="w-[256px] max-w-full bg-white rounded-xl border border-[#141413]/10 shadow-xl p-4 text-[12px]">
        <div className="flex items-center gap-3 mb-3" role="tablist" aria-label={t("Source")}>
          {(['theme', 'custom'] as const).map(id => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={tab === id ? 'font-medium' : 'text-[#73716A]'}>{id === 'theme' ? t("Theme") : t("Custom")}</button>)}
          {showLabel && <button aria-label={t("Close")} className="ml-auto w-5 h-5 grid place-items-center rounded hover:bg-[#ECECEA]" onClick={() => setOpen(false)}><X size={14} /></button>}
        </div>
        {tab === 'theme' ? <>
          <div className="mb-2 text-[11px] text-[#73716A]">{label}</div>
          <div className="grid grid-cols-6 gap-2">{colors.map(c => {
            const checked = !mixed && c === selected;
            return <button key={c} title={c} aria-label={c} aria-pressed={checked} onClick={() => change(fromHex(c))}
              className="h-7 rounded-md border border-black/10 grid place-items-center cursor-pointer" style={{ background: `linear-gradient(${c},${c}), ${checker}` }}>
              {checked && <Check size={15} color="white" style={{ filter: 'drop-shadow(0 0 2px #333)' }} />}
            </button>;
          })}</div>
        </> : <div className="space-y-2">
          <div role="slider" tabIndex={0} aria-label={t("Saturation and brightness")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(color.s * 100)} aria-valuetext={t("Saturation {0}%, brightness {1}%", Math.round(color.s * 100), Math.round(color.v * 100))}
            className="relative h-[150px] rounded-md overflow-hidden touch-none cursor-crosshair"
            style={{ background: `linear-gradient(transparent,black),linear-gradient(90deg,white,hsl(${color.h} 100% 50%))` }}
            onPointerDown={e => { if (e.isPrimary && e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); move(e); } }}
            onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}
            onKeyDown={e => {
              const step = e.shiftKey ? 0.1 : 0.01;
              const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
              if (d) { e.preventDefault(); e.stopPropagation(); change({ ...color, s: clamp(color.s + d[0]), v: clamp(color.v + d[1]) }); }
            }}>
            <span className="pointer-events-none absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_2px_#333]" style={{ left: `${color.s * 100}%`, top: `${(1 - color.v) * 100}%`, background: hex }} />
          </div>
          <input aria-label={t("Hue")} type="range" min={0} max={360} value={Math.round(color.h)} onChange={e => change({ ...color, h: Number(e.target.value) })} className="dc-color-slider" style={{ background: 'linear-gradient(to right,red,yellow,lime,cyan,blue,magenta,red)' }} />
          <input aria-label={t("Alpha")} type="range" min={0} max={100} value={Math.round(color.a * 100)} onChange={e => change({ ...color, a: Number(e.target.value) / 100 })} className="dc-color-slider" style={{ background: `linear-gradient(90deg,transparent,${hex}), ${checker}` }} />
          <div className="flex items-center gap-2">
            {picker && <button type="button" aria-label={t("Pick color from screen")} title={t("Pick color from screen")} className="p-1 rounded hover:bg-[#F3F3F1]" onClick={async () => {
              try { const result = await new picker().open(); change({ ...fromHex(result.sRGBHex), a: color.a }); } catch { inputRef.current?.focus(); }
            }}><Pipette size={15} /></button>}
            <div className="flex w-full min-w-0 items-center bg-[#F5F5F4] rounded-md p-1.5">
              <input ref={inputRef} aria-label={t("Hex color")} value={draft} className="min-w-0 w-full px-1 font-mono-code" onChange={e => setDraft(e.target.value)}
                onBlur={() => { if (draft !== hex) acceptHex(); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
              <input aria-label={t("Alpha percent")} inputMode="numeric" value={alpha} className="w-9 border-l text-right font-mono-code" onChange={e => {
                const raw = e.target.value.trim();
                if (!/^\d{0,3}$/.test(raw)) return;
                setAlpha(raw);
                if (raw && Number(raw) <= 100) change({ ...color, a: Number(raw) / 100 });
              }} onBlur={() => setAlpha(String(Math.round(color.a * 100)))} /><span>%</span>
            </div>
          </div>
        </div>}
        {contrast !== undefined && contrastHint(toHex(color), selected && !mixed ? contrast : null)}
      </div>
    </ScreenOverlay>}
  </span>;
};
