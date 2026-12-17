import React from 'react';
import { RotateCcw } from 'lucide-react';
import { t } from '../i18n';
import type { SelectedElementInfo } from '../types/design';

export const compactField = 'min-w-0 w-full rounded-md bg-[#F3F3F1] px-2 h-7 text-[11px] outline-none focus:ring-1 focus:ring-blue-500';
export const smallAction = 'rounded-md border border-black/10 px-2 py-1 text-[11px] hover:bg-black/5 disabled:opacity-40 cursor-pointer disabled:cursor-default';

export function StyleDetails({ element, update }: {
  element: SelectedElementInfo; update: (patch: Record<string, string>) => void;
}) {
  const sides = [['top', t('Top')], ['right', t('Right')], ['bottom', t('Bottom')], ['left', t('Left')]];
  const corners = [['top-left', t('Top left')], ['top-right', t('Top right')], ['bottom-right', t('Bottom right')], ['bottom-left', t('Bottom left')]];
  const field = (key: string, label: string, choices?: string[]) => {
    const mixed = element.mixedStyles.includes(key);
    const current = mixed ? '' : element.details?.[key] || '';
    const editable = element.overrides?.includes(key);
    const apply = (value: string) => update({ [key]: value });
    return <div key={key} className="flex items-center gap-1">
      <span className="w-[42%] truncate" title={label}>{label}</span>
      {choices ? <select className={compactField + ' flex-1'} value={current} aria-label={label} onChange={e => apply(e.target.value)}>
        {mixed && <option disabled value="">{t('Mixed')}</option>}
        {Array.from(new Set([...choices, ...(current ? [current] : [])])).map(v => <option key={v}>{v}</option>)}
      </select> : <input key={current + mixed} className={compactField + ' flex-1 font-mono-code'} aria-label={label}
        placeholder={mixed ? t('Mixed') : ''} defaultValue={current} title={current}
        onKeyDown={e => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') { e.currentTarget.value = current; e.currentTarget.blur(); }
        }}
        onBlur={e => {
          const input = e.currentTarget;
          const raw = input.value.trim();
          if (raw === current) return;
          const value = key !== 'aspect-ratio' && /^-?\d+(\.\d+)?$/.test(raw) ? raw + 'px' : raw;
          if (value && !CSS.supports(key, value)) { input.value = current; return; }
          apply(value);
        }} />}
      <button className="p-1 rounded hover:bg-black/5 disabled:opacity-25" title={t('Clear override for {0}', label)}
        disabled={!editable} onClick={() => apply('')}><RotateCcw size={12}/></button>
    </div>;
  };
  const overflow = ['visible', 'hidden', 'clip', 'scroll', 'auto'];
  return <fieldset disabled={element.locked} className="min-w-0 px-3.5 text-[11px]">
    <details className="py-2 space-y-1.5">
      <summary className="font-medium cursor-pointer">{t('Spacing and fill overrides')}</summary>
      <p className="text-[#706E68]">{t('Computed values. Reset removes this local setting only.')}</p>
      {field('gap', t('Gap'))}
      {field('background-color', t('Fill'))}
      {sides.map(([side, name]) => field('padding-' + side, t('Padding') + ' · ' + name))}
      {sides.map(([side, name]) => field('margin-' + side, t('Margin') + ' · ' + name))}
    </details>
    <details className="py-2 space-y-1.5">
      <summary className="font-medium cursor-pointer">{t('Corners, edges and overflow')}</summary>
      {corners.map(([corner, name]) => field('border-' + corner + '-radius', name))}
      {field('overflow-x', t('Horizontal overflow'), overflow)}
      {field('overflow-y', t('Vertical overflow'), overflow)}
      {field('aspect-ratio', t('Aspect ratio'))}
      {sides.map(([side, name]) => <React.Fragment key={side}>
        {field('border-' + side + '-style', name + ' · ' + t('Border style'), ['none','solid','dashed','dotted','double'])}
        {field('border-' + side + '-width', name + ' · ' + t('Border width'))}
        {field('border-' + side + '-color', name + ' · ' + t('Border color'))}
      </React.Fragment>)}
    </details>
  </fieldset>;
}
