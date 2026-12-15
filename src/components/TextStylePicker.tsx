import { t } from '../i18n';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { SelectedElementInfo } from '../types/design';
import { CanvasTheme } from './CanvasTheme';
import { ScreenOverlay } from './ScreenOverlay';

const familyName = (font: string) => font.split(',')[0].replace(/["']/g, '').trim();
const fontWeights = () => [['100', t('Thin')], ['200', t('Extra light')], ['300', t('Light')], ['400', t('Regular')], ['500', t('Medium')], ['600', t('Semibold')], ['700', t('Bold')], ['800', t('Extra bold')], ['900', t('Black')]];
const fieldClass = 'h-8 min-w-0 w-full rounded-md bg-[#F3F3F1] px-2 text-[12px] outline-none focus:ring-1 focus:ring-[#527FB0]';

export const NumberField: React.FC<{ label: string; value: string; min?: number; max?: number; step?: number; unit?: string; mixed?: boolean; onChange: (value: string) => void }> = ({ label, value, min, max, step = 1, unit, mixed, onChange }) => {
  const ref = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (document.activeElement !== ref.current) setDraft(value); }, [value]);
  return <label className="relative block" title={label}>
    <input ref={ref} type="number" aria-label={label} placeholder={mixed ? t("Mixed") : undefined} value={draft} min={min} max={max} step={step} onChange={(e) => {
      const next = e.target.value;
      setDraft(next);
      if (next === '' || (Number.isFinite(Number(next)) && (min === undefined || Number(next) >= min) && (max === undefined || Number(next) <= max))) onChange(next);
    }} onBlur={() => setDraft(value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); }} className={`${fieldClass} ${unit ? 'pr-7' : ''}`} />
    {unit && <span className="absolute right-2 top-2 text-[11px] text-[#8C8A82] pointer-events-none">{unit}</span>}
  </label>;
};

/** Text styles come from the artboard's rendered theme, rather than fixed canvas presets. */
export const TextStylePicker: React.FC<{ element: SelectedElementInfo; onChange: (styles: Record<string, string>) => void }> = ({ element, onChange }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'theme' | 'custom'>('theme');
  const [search, setSearch] = useState('');
  const [menu, setMenu] = useState<'font' | 'weight' | null>(null);
  const [fontSearch, setFontSearch] = useState('');
  const { textStyles } = useContext(CanvasTheme);
  const styles = element.styles;
  const family = familyName(styles.fontFamily || 'sans-serif');
  const size = parseFloat(styles.fontSize) || 16;
  const mixed = (key: string) => element.mixedStyles.includes(key);
  const matching = textStyles.find(preset => Object.keys(preset.styles).every(key => !mixed(key) && preset.styles[key] === styles[key as keyof typeof styles]));
  const displayedSize = mixed('fontSize') ? t("Mixed") : size;
  const weights = fontWeights();
  const displayedWeight = weights.find(([v]) => v === styles.fontWeight)?.[1] || styles.fontWeight;
  const label = matching?.name || `${family} · ${displayedSize}`;
  const fonts = Array.from(new Set([family, ...textStyles.map((preset) => familyName(preset.styles.fontFamily)), 'system-ui', 'Arial', 'Georgia', 'sans-serif', 'serif', 'monospace']));
  const fontOptions = fonts.filter((name) => name.toLowerCase().includes(fontSearch.toLowerCase()));
  if (fontSearch.trim() && !fonts.some((name) => name.toLowerCase() === fontSearch.trim().toLowerCase())) fontOptions.push(fontSearch.trim());
  const lineHeight = styles.lineHeight === 'normal' ? '' : String(Math.round(parseFloat(styles.lineHeight || '') / size * 100) / 100);

  return <span className="relative inline-flex">
    <button type="button" aria-label={t("Text style: {0}", label)} aria-haspopup="dialog" aria-expanded={open} disabled={element.locked} onClick={() => { if (!open) { setTab('theme'); setSearch(''); } setOpen(!open); setMenu(null); }} className={`h-7 px-2 rounded-md flex items-center gap-2 text-[12px] cursor-pointer disabled:opacity-40 ${open ? 'bg-[#E7E7E4]' : 'hover:bg-[#F3F2EC]'}`}>
      <span className="text-[#73716A]">Tᵀ</span><span className="max-w-[146px] truncate">{label}</span><ChevronDown size={12} />
    </button>
    {open && <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={6} onClose={() => setOpen(false)}>
      <div role="dialog" aria-label={t("Text style")} className="w-[264px] bg-white rounded-xl border border-[#141413]/10 shadow-xl p-2 text-[12px]" onMouseDown={(e) => e.stopPropagation()}>
        <div role="tablist" aria-label={t("Text style source")} className="flex gap-1 pb-2">
          {(['theme', 'custom'] as const).map((id) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setMenu(null); }} className={`px-2 py-1.5 rounded-md cursor-pointer ${tab === id ? 'text-[#141413] font-medium' : 'text-[#8C8A82]'}`}>{id === 'theme' ? t("Theme") : t("Custom")}</button>)}
        </div>
        {tab === 'theme' ? <>
          <label className="relative block mb-1"><Search size={13} className="absolute left-2 top-2.5 text-[#8C8A82]" /><input aria-label={t("Search styles")} placeholder={t("Search styles")} value={search} onChange={(e) => setSearch(e.target.value)} className={`${fieldClass} pl-7`} /></label>
          <div className="max-h-[260px] overflow-auto studio-scroll">
            {textStyles.filter((preset) => `${preset.name} ${preset.styles.fontFamily} ${preset.styles.fontSize}`.toLowerCase().includes(search.toLowerCase())).map((preset, i) => <button key={i} aria-pressed={preset === matching} onClick={() => onChange(preset.styles)} className="w-full flex items-center gap-2 px-2 py-2 rounded-md hover:bg-[#F3F3F1] text-left cursor-pointer">
              <span className="truncate flex-1" style={{ fontFamily: preset.styles.fontFamily, fontWeight: preset.styles.fontWeight }}>{preset.name}</span><span className="text-[11px] text-[#8C8A82]">{preset.styles.fontSize}</span>{preset === matching && <Check size={13} />}
            </button>)}
            {!textStyles.length && <p className="p-2 text-[#8C8A82]">{t("No theme styles")}</p>}
          </div>
        </> : <div className="space-y-2">
          <div className="relative">
            <button aria-label={t("Font: {0}", family)} aria-haspopup="dialog" aria-expanded={menu === 'font'} onClick={() => { setMenu(menu === 'font' ? null : 'font'); setFontSearch(''); }} className={`${fieldClass} flex items-center justify-between gap-2 cursor-pointer`}><span className="truncate">{family}</span><ChevronDown size={12} /></button>
            {menu === 'font' && <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={4} onClose={() => setMenu(null)}><div role="dialog" aria-label={t("Font")} className="w-[246px] rounded-xl border border-[#141413]/10 bg-white p-2 shadow-xl">
              <input aria-label={t("Search fonts")} placeholder={t("Search fonts")} value={fontSearch} onChange={(e) => setFontSearch(e.target.value)} className={fieldClass} />
              <div className="max-h-[210px] overflow-auto studio-scroll mt-1">{fontOptions.map((name) => <button key={name} aria-pressed={name === family} className="w-full px-2 py-2 rounded-md text-left text-[12px] hover:bg-[#F3F3F1] cursor-pointer" style={{ fontFamily: name }} onClick={() => { const original = textStyles.find((preset) => familyName(preset.styles.fontFamily) === name); onChange({ fontFamily: original?.styles.fontFamily || name }); setMenu(null); }}>{name}</button>)}</div>
            </div></ScreenOverlay>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <button aria-label={t("Weight: {0}", displayedWeight)} aria-haspopup="menu" aria-expanded={menu === 'weight'} onClick={() => setMenu(menu === 'weight' ? null : 'weight')} className={`${fieldClass} flex items-center justify-between gap-1 cursor-pointer`}><span>{displayedWeight}</span><ChevronDown size={12} /></button>
              {menu === 'weight' && <ScreenOverlay anchorStyle={{ left: 0, top: '100%' }} placement="below" align="start" gap={4} onClose={() => setMenu(null)}><div role="menu" aria-label={t("Weight")} className="canvas-menu studio-scroll">{weights.map(([value, name]) => <button key={value} role="menuitemradio" aria-checked={styles.fontWeight === value} onClick={() => { onChange({ fontWeight: value }); setMenu(null); }}><span>{name}</span>{styles.fontWeight === value && <Check size={13} />}</button>)}</div></ScreenOverlay>}
            </div>
            <NumberField label={t("Font size")} mixed={mixed('fontSize')} value={mixed('fontSize') ? '' : String(size)} min={1} max={1024} unit="px" onChange={(value) => onChange({ fontSize: value ? `${value}px` : '' })} />
            <NumberField label={t("Line height")} value={lineHeight} min={0.1} max={10} step={0.1} onChange={(value) => onChange({ lineHeight: value })} />
            <NumberField label={t("Letter spacing")} value={String(parseFloat(styles.letterSpacing || '') || 0)} step={0.1} unit="px" onChange={(value) => onChange({ letterSpacing: value ? `${value}px` : '' })} />
          </div>
        </div>}
      </div>
    </ScreenOverlay>}
  </span>;
};
