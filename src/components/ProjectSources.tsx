import React, { useMemo, useState } from 'react';
import { t } from '../i18n';
import type { DesignProject, DesignSources } from '../types/design';
import { getProjectPages } from '../utils/pageHelpers';
import { compactField, smallAction } from './StyleDetails';

type Source = DesignSources['files'][number];
const id = (file: Source) => file.kind + '/' + file.name;
const kinds = ['component', 'style', 'reference'] as const;
const accept = {
  component: '.tsx,.jsx,.ts,.js,.vue,.svelte,.astro,.html,.swift',
  style: '.css,.scss,.less',
  reference: '.html,.png,.jpg,.jpeg,.svg,.webp,.pdf',
};

async function describe(file: File, kind: Source['kind']): Promise<Source> {
  const buffer = await file.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)),
    b => b.toString(16).padStart(2, '0')).join('');
  const source: Source = { name: file.webkitRelativePath || file.name, kind, hash };
  if (kind === 'style') {
    // Keep named colors only. The chosen stylesheet is never run or embedded.
    const css = new TextDecoder().decode(buffer).replace(/\/\*[\s\S]*?\*\//g, '');
    source.tokens = Array.from(css.matchAll(/(--[\w-]+)\s*:\s*(#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8})\s*(?=[;}])/gi),
      ([, key, value]) => key + ': ' + value);
  }
  return source;
}

export function ProjectSources({ project, commit }: {
  project: DesignProject; commit: (fn: (p: DesignProject) => DesignProject) => void;
}) {
  const saved = project.designSources || { version: '', rules: '', files: [] };
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DesignSources>(saved);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const base = new Map(saved.files.map(f => [id(f), f]));
  const changes = draft.files.filter(f => f.hash !== base.get(id(f))?.hash || !!f.missing !== !!base.get(id(f))?.missing);
  const removed = saved.files.filter(f => !draft.files.some(d => id(d) === id(f)));
  const dirty = changes.length + removed.length > 0 || draft.version !== saved.version || draft.rules !== saved.rules;
  const referenced = useMemo(() => {
    const names = new Set<string>();
    if (open) for (const page of getProjectPages(project)) for (const board of page.artboards) {
      if (!board.html.includes('data-component')) continue;
      const doc = document.implementation.createHTMLDocument('');
      doc.documentElement.innerHTML = board.html;
      for (const node of doc.querySelectorAll<HTMLElement>('[data-component]')) {
        if (node.dataset.component) names.add(node.dataset.component);
      }
    }
    return Array.from(names);
  }, [open, project]);
  const missing = referenced.filter(name => !draft.files.some(f => {
    if (f.kind !== 'component' || f.missing) return false;
    const parts = f.name.replace(/\.\w+$/, '').split('/');
    return (parts.at(-1) === 'index' ? parts.at(-2) : parts.at(-1)) === name;
  }));

  async function read(files: File[], kind: Source['kind']) {
    setError('');
    setLoading(true);
    try {
      const entries: Source[] = [];
      for (const file of files) {
        if (/(^|\/)(?:\.|node_modules\/|dist\/)/.test(file.webkitRelativePath)) continue;
        if (!accept[kind].split(',').some(ext => file.name.toLowerCase().endsWith(ext))) continue;
        entries.push(await describe(file, kind));
      }
      if (!entries.length) { setError(t('No supported files found.')); return; }
      const next = new Map(entries.map(file => [id(file), file]));
      for (const old of saved.files) {
        if (old.kind === kind && !next.has(id(old))) next.set(id(old), { ...old, missing: true });
      }
      setDraft(prev => ({ ...prev, files: [...prev.files.filter(f => f.kind !== kind), ...next.values()] }));
    } catch { setError(t('Could not read the selected files.')); }
    finally { setLoading(false); }
  }

  return <details className="shrink-0 max-h-[58vh] overflow-y-auto border-b border-black/10 px-3.5 py-2 text-[11.5px] space-y-2" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">{t('Project design system')} {saved.version}</summary>
    {open && <fieldset disabled={loading} className="space-y-2 min-w-0">
      <p className="text-[#67655F]">{t('Choose sources again to compare. Only names, file fingerprints and CSS colors are saved with this project.')}</p>
      <div className="flex flex-wrap gap-1">
        {kinds.map((kind, i) => <label key={kind} className={smallAction + ' relative focus-within:ring-1 focus-within:ring-blue-500'}>
          + {[t('Component folder'), t('Stylesheets'), t('References')][i]}
          <input type="file" multiple accept={accept[kind]} {...(kind === 'component' && { webkitdirectory: '' })}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            onChange={e => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              if (files.length) void read(files, kind);
            }}/>
        </label>)}
      </div>
      <input className={compactField} aria-label={t('System version')} placeholder={t('System version')} value={draft.version}
        onChange={e => setDraft({ ...draft, version: e.target.value })}/>
      <textarea className="w-full resize-y bg-[#F3F3F1] px-2 py-1 rounded" aria-label={t('Design rules')} placeholder={t('Design rules')}
        value={draft.rules} onChange={e => setDraft({ ...draft, rules: e.target.value })}/>
      {error && <p role="alert">{error}</p>}
      {loading && <p role="status">{t('Reading sources…')}</p>}
      {dirty && <div className="bg-[#F6F5F0] p-2 rounded break-words">
        <b>{t('Review changes for {0}', project.canvasTitle || project.title)}</b>
        {draft.version !== saved.version && <p>{saved.version || '—'} → {draft.version || '—'}</p>}
        {draft.rules !== saved.rules && <p>{saved.rules || '—'} → {draft.rules || '—'}</p>}
        {removed.map(file => <p key={id(file)}>{t('Removed')} · {file.name}</p>)}
      </div>}
      {draft.files.map(file => <div key={id(file)} className="flex items-start gap-1">
        <div className="flex-1 min-w-0 break-words">
          <span className={file.missing ? 'text-[#A54823]' : ''}>
            {file.missing ? t('Missing') : changes.includes(file) ? base.has(id(file)) ? t('Changed') : t('Added') : t('Unchanged')}
            {' · '}{file.name}
          </span>
          {file.tokens?.map((token, i) => <p className="font-mono-code text-[10px]" key={i}>{token}</p>)}
        </div>
        <button type="button" className={smallAction} aria-label={t('Forget {0}', file.name)}
          onClick={() => setDraft({ ...draft, files: draft.files.filter(f => f !== file) })}>×</button>
      </div>)}
      {missing.map(name => <p role="alert" key={name}>{t('Missing component · {0}', name)}</p>)}
      <div className="flex gap-2">
        <button className={smallAction} disabled={!dirty} onClick={() => commit(p => p.id === project.id ? { ...p, designSources: draft } : p)}>
          {t('Apply to this project')}
        </button>
        <button className={smallAction} disabled={!dirty && !error} onClick={() => { setDraft(saved); setError(''); }}>{t('Discard changes')}</button>
      </div>
    </fieldset>}
  </details>;
}
