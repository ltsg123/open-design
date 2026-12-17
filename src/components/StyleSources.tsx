import React, { useMemo, useState } from 'react';
import { t } from '../i18n';
import type { ArtboardItem, DesignProject, SelectedElementInfo } from '../types/design';
import { styleSources, installTweak, tweakDefault, type Declaration } from '../utils/styleSources';
import { compactField, smallAction } from './StyleDetails';

const describe = (d: Declaration) => [d.inherited && t('Ancestor'), d.selector, d.inline && t('Inline'), d.property + ': ' + d.value].filter(Boolean).join(' · ');

export function StyleSources({ board, element, update, updateHtml, parent }: {
  board: ArtboardItem; element: SelectedElementInfo | null;
  update?: (patch: Record<string, string>) => void; updateHtml: (id: string, html: string) => void; parent?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(0);
  const [draft, setDraft] = useState<string>();
  const sources = useMemo(() => open ? styleSources(board.html, element?.selector) : [], [open, board.html, element?.selector]);
  const source = sources[choice] || sources[0];
  const value = (draft ?? source?.value ?? '').trim();
  const valid = !!source && !!value && !/[;{}<>]/.test(value) && CSS.supports(source.property, value);
  const cssKey = source?.property.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const computed = element && source && (element.variables?.[source.property] || element.details?.[source.property] ||
    element.styles[cssKey as keyof SelectedElementInfo['styles']]);
  const refs = source?.value.match(/--[\w-]+/g) || [];
  return <details className="text-[11px] px-3 py-2 space-y-1.5 shrink-0 overflow-y-auto max-h-[30vh]" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">{t('Style sources')}</summary>
    {open && (source ? <>
      <select className={compactField} aria-label={t('CSS declaration')} value={sources.indexOf(source)}
        onChange={e => { setChoice(Number(e.target.value)); setDraft(undefined); }}>
        {sources.map((d, i) => <option key={i} value={i}>{describe(d)}</option>)}
      </select>
      <p className="break-words">{source.inline ? t('Inline') : t('Shared stylesheet')} · {source.selector}</p>
      {refs.map((key, i) => <p key={i} className="break-all font-mono-code">{key} → {element?.variables?.[key] ||
        sources.find(d => d.property === key)?.value || t('Unknown')}</p>)}
      {computed && <p className="break-words">{t('Computed on this layer · {0}', computed)}</p>}
      {source.inherited && parent && element && element.breadcrumb.length > 1 && <button className={smallAction} onClick={parent}>{t('Select parent container')}</button>}
      <input aria-label={t('CSS value')} className={compactField} value={draft ?? source.value} onChange={e => setDraft(e.target.value)}/>
      {!valid && <p role="alert">{t('Invalid CSS value')}</p>}
      <div className="flex flex-wrap gap-1">
        {element && update && <button className={smallAction} disabled={!valid || board.locked || element.locked}
          onClick={() => { update({ [source.property]: value }); setChoice(0); setDraft(undefined); }}>{t('Only this layer')}</button>}
        {!source.inline && <button className={smallAction} disabled={board.locked || !source.editable || !valid || value === source.value}
          onClick={() => { updateHtml(board.id, source.write(value)); setDraft(undefined); }}>
          {t('Change shared rule · {0} matches', source.count)}
        </button>}
      </div>
      <p className="text-[#706E68]">{t('Matches are direct. Cascading styles may affect descendants.')}</p>
    </> : <p>{t('No inline or local CSS rules found. Inspect the full source below.')}</p>)}
  </details>;
}

export function TweakBuilder({ board, boards, commit }: {
  board: ArtboardItem; boards: ArtboardItem[]; commit: (fn: (project: DesignProject) => DesignProject) => void;
}) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(0);
  const [label, setLabel] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const all = useMemo(() => open ? boards.map(b => ({
    board: b, choices: styleSources(b.html).filter(d => tweakDefault(d) !== undefined),
  })) : [], [open, boards]);
  const choices = all.find(b => b.board.id === board.id)?.choices || [];
  const source = choices[choice] || choices[0];
  const targets = source ? all.flatMap(({ board: candidate, choices: list }) => {
    const same = list.filter(d => d.selector === source.selector && d.property === source.property && d.inline === source.inline);
    const match = candidate.id === board.id ? source : same.length === 1 ? same[0] : undefined;
    if (!match || candidate.locked || candidate.hidden || (candidate.tweakControls?.length || 0) >= 12) return [];
    return [{ board: candidate, match }];
  }) : [];
  const active = targets.filter(item => item.board.id === board.id || selected.includes(item.board.id));
  const create = () => {
    if (!source || !active.length) return;
    const key = 'style-' + crypto.randomUUID().slice(0, 12);
    const name = label.trim() || source.property + ' · ' + source.selector;
    commit(project => {
      if (!active.every(item => project.artboards.some(ab => ab.id === item.board.id && ab.html === item.board.html && !ab.locked && !ab.hidden))) return project;
      return { ...project, artboards: project.artboards.map(ab => {
        const target = active.find(item => item.board.id === ab.id);
        return target ? installTweak(ab, target.match, key, name, active.map(item => item.board.id)) : ab;
      }) };
    });
    setLabel(''); setSelected([]); setChoice(0);
  };
  return <details className="text-[11px] space-y-2" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="font-medium cursor-pointer">{t('Create a tweak from a style')}</summary>
    {open && (source && active.some(item => item.board.id === board.id) ? <>
      <select className={compactField} aria-label={t('Style to control')} value={choices.indexOf(source)}
        onChange={e => { setChoice(Number(e.target.value)); setSelected([]); }}>
        {choices.map((d, i) => <option key={i} value={i}>{describe(d)}</option>)}
      </select>
      <input className={compactField} aria-label={t('Control name')} placeholder={t('Control name')} value={label} onChange={e => setLabel(e.target.value)}/>
      <p>{t('Same selector and property on this page')}</p>
      {targets.map(item => <label key={item.board.id} className="flex items-center gap-2">
        <input type="checkbox" aria-label={t('Link tweak to {0}', item.board.title)}
          disabled={item.board.id === board.id} checked={active.includes(item)}
          onChange={e => setSelected(e.target.checked ? [...selected, item.board.id] : selected.filter(id => id !== item.board.id))}/>
        <span className="min-w-0 truncate">{item.board.title} · {item.match.value} × {item.match.count}</span>
      </label>)}
      <button className={smallAction} onClick={create}>{active.length === 1 ? t('Create control on this artboard') : t('Create control on {0} artboards', active.length)}</button>
    </> : <p>{t('Select an unlocked artboard with a hex or RGB color, spacing or font size in px and fewer than 12 controls.')}</p>)}
  </details>;
}
