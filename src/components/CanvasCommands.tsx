import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { t } from '../i18n';
import type { ArtboardItem, DesignProject } from '../types/design';
import { canvasLayers } from '../utils/canvasLayers';
import { createSection, deriveBoard, includeSections, routeList, setPrototypeStart, transferSelection } from '../utils/designActions';
import { getProjectPages } from '../utils/pageHelpers';
import { findDesign, replaceDesign, type RenderedText } from '../utils/designSearch';
import { gridText, parseGrid, readTable, tableBoard } from '../utils/designTable';

export type CanvasCommand = 'find' | 'derive' | 'transfer' | 'section' | 'table' | 'routes' | 'shortcuts';
export type CommandFocus = 'canvas' | 'frame' | 'object' | 'layers' | 'input';
type Props = {
  command: CanvasCommand;
  setCommand: (next: CanvasCommand | null) => void;
  project: DesignProject;
  selected: string[];
  inner?: string;
  content: RenderedText;
  focus: CommandFocus;
  commit: (next: DesignProject, focusId?: string, message?: string) => void;
  locate: (id: string, selector?: string) => void;
  play: (id: string) => void;
  copy: (text: string) => void;
};
const field = 'w-full min-w-0 rounded-lg border border-black/15 bg-white px-3 py-2 focus:outline-2 focus:outline-blue-600';
const actions = 'flex flex-wrap items-center gap-2';
const hint = 'leading-5 text-xs text-[#6D6A62]';
function Action({ children, onClick, primary, disabled, label }: React.PropsWithChildren<{
  onClick: () => void; primary?: boolean; disabled?: boolean; label?: string;
}>) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
    className={'inline-flex items-center justify-center min-h-8 px-3 py-1.5 rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-default ' +
      (primary ? 'bg-[#262624] text-white hover:bg-[#494844]' : 'border border-black/10 hover:bg-black/5')}>
    {children}
  </button>;
}
export function CanvasCommands(props: Props) {
  const { command, setCommand } = props;
  const labels = { find: t('Find and replace'), derive: t('Create variants'), transfer: t('Move or copy to page'),
    section: t('Section'), table: t('Table'), routes: t('Prototype routes'), shortcuts: t('Keyboard shortcuts') };
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog ref={dialog} aria-label={t('Canvas tools')} onCancel={e => { e.preventDefault(); setCommand(null); }}
    className="m-auto max-h-[85dvh] w-[640px] max-w-[94vw] bg-white rounded-2xl text-[13px] text-[#252522] shadow-2xl backdrop:bg-black/20">
    <div className="flex items-center justify-between px-4 pt-3 pb-2">
      <h2 className="font-semibold text-base">{t('Canvas tools')}</h2>
      <Action label={t('Close')} onClick={() => setCommand(null)}><X size={15} /></Action>
    </div>
    <nav className="flex flex-wrap gap-1 px-3 pb-3 border-b border-black/10">
      {(Object.keys(labels) as CanvasCommand[]).map(tab => <button key={tab} aria-pressed={tab === command}
        className="rounded-md px-2.5 py-1.5 text-xs text-[#635F58] hover:bg-[#F6F5F1] aria-pressed:bg-[#ECEBE6] aria-pressed:text-black cursor-pointer"
        onClick={() => setCommand(tab)}>{labels[tab]}</button>)}
    </nav>
    <div className="grid gap-4 min-w-0 p-5">
      {command === 'find' && <Find {...props} />}
      {command === 'derive' && <Derive {...props} />}
      {command === 'transfer' && <Transfer {...props} />}
      {command === 'section' && <Section {...props} />}
      {command === 'table' && <Table {...props} />}
      {command === 'routes' && <Routes {...props} />}
      {command === 'shortcuts' && <Shortcuts focus={props.focus} />}
    </div>
  </dialog>;
}

function Find({project, selected, inner, content, commit, locate}: Props) {
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [exact, setExact] = useState(false);
  const [scoped, setScoped] = useState(false);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState('');
  const pending = project.artboards.some(board => !board.locked && !board.hidden &&
    canvasLayers(project).some(item => item.data.id === board.id) && content[board.id]?.html !== board.html);
  const hits = useMemo(() => findDesign(project,content,query,exact,scoped ? selected : undefined,!!inner),
    [project,content,query,exact,scoped,selected,inner]);
  const cursor = hits.length ? index % hits.length : 0;
  const hit = hits[cursor];
  const next = (direction: number) => setIndex((cursor + direction + hits.length) % Math.max(1,hits.length));
  const replace = (all: boolean) => {
    if (!hit || pending) return;
    const batch = all ? hits : [hit];
    try {
      const result = replaceDesign(project, batch, replacement);
      commit(result, undefined, t('Replaced {0} matches', batch.length));
    } catch { setError(t('The text changed. Reopen search and try again.')); }
  };
  return <>
    <div className={actions}>
      <input autoFocus value={query} aria-label={t('Find')} placeholder={t('Find visible text or artboard names')} className={field + ' flex-1'}
        onChange={e => {setQuery(e.target.value); setIndex(0);}}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode !== 229) next(e.shiftKey ? -1 : 1); }}/>
      <output aria-label={t('Matches')}>{hit ? cursor + 1 : 0} / {hits.length}</output>
      <Action label={t('Previous match')} onClick={() => next(-1)} disabled={!hit}><ArrowUp size={16}/></Action>
      <Action label={t('Next match')} onClick={() => next(1)} disabled={!hit}><ArrowDown size={16}/></Action>
    </div>
    <div className={actions}>
      <label className="flex items-center gap-1"><input type="checkbox" checked={exact} onChange={e => {setExact(e.target.checked); setIndex(0);}}/>{t('Match case')}</label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={scoped} disabled={!selected.length} onChange={e => {setScoped(e.target.checked); setIndex(0);}}/>{t('Selection only')}</label>
    </div>
    <input value={replacement} aria-label={t('Replace with')} placeholder={t('Replace with')} className={field} onChange={e => setReplacement(e.target.value)} />
    {hit && <div className="rounded-lg p-3 bg-[#F6F5F1] break-words">
      <p className="text-xs text-[#73716A] truncate mb-2">{hit.label || t('Text')} {hit.selector}</p>
      {hit.text.slice(Math.max(0,hit.offset-55),hit.offset)}
      <del className="bg-red-100">{hit.text.slice(hit.offset,hit.offset+hit.length)}</del>
      <ins className="bg-green-100">{replacement}</ins>{hit.text.slice(hit.offset+hit.length,hit.offset+hit.length+55)}
    </div>}
    <p className={hint}>{pending ? t('Reading rendered text…') : t('This page only. Hidden and locked content is skipped.')}</p>
    {error && <p role="alert">{error}</p>}
    <div className={actions}>
      <Action disabled={!hit} onClick={() => locate(hit.id,hit.selector)}>{t('Show on canvas')}</Action>
      <Action disabled={!hit || pending} onClick={() => replace(false)}>{t('Replace')}</Action>
      <Action primary disabled={!hit || pending} onClick={() => replace(true)}>{t('Replace all')}</Action>
    </div>
  </>;
}

function selectedBoard({project,selected}: Props) {
  return selected.length === 1 ? project.artboards.find(b => !b.hidden && b.id === selected[0]) : undefined;
}
function Derive(props: Props) {
  const { project, inner, commit } = props;
  const source = selectedBoard(props);
  if (!source) return <p>{t('Select one artboard first.')}</p>;
  const derive = (states: NonNullable<ArtboardItem['derivedFrom']>['state'][]) => {
    const next = { ...project, artboards: [...project.artboards] };
    for (const state of states) next.artboards.push(deriveBoard(next, source, state, inner));
    commit(next, next.artboards[project.artboards.length].id);
  };
  return <>
    <p className="font-semibold truncate">{source.title} · {source.width} × {source.height}</p>
    <p className={hint}>{t('Create editable copies beside this design. Only the selected region or main content changes.')}</p>
    <div className={actions}>
      <Action primary onClick={() => derive(['alternative'])}>{t('Alternative layout')}</Action>
      <Action onClick={() => derive(['empty','loading','error'])}>{t('Empty, loading and error states')}</Action>
    </div>
  </>;
}

function Transfer({project, selected, commit}: Props) {
  const pages = getProjectPages(project).filter(page => page.id !== project.activePageId);
  const [target,setTarget] = useState(pages[0]?.id ?? '');
  const [name,setName] = useState('');
  const [error,setError] = useState(false);
  const transfer = (copy: boolean) => {
    const next = transferSelection(project, selected, target, copy, name.trim());
    if (!next) {setError(true); return;}
    commit(next, undefined, t('Opened the destination page. Undo to return.'));
  };
  return <>
    <p>{t('{0} selected objects and their attached comments',includeSections(project,selected).size)}</p>
    <select aria-label={t('Destination page')} className={field} value={target} onChange={e => setTarget(e.target.value)}>
      <option value="">{t('New page')}</option>
      {pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
    {!target && <input aria-label={t('Page name')} className={field} placeholder={t('Page name')} value={name} onChange={e => setName(e.target.value)}/>}
    {error && <p role="alert">{t('Check the destination and unlock the objects before moving.')}</p>}
    <div className={actions}>
      <Action disabled={!selected.length} primary onClick={() => transfer(false)}>{t('Move to page')}</Action>
      <Action disabled={!selected.length} onClick={() => transfer(true)}>{t('Copy to page')}</Action>
    </div>
  </>;
}

function Section({project, selected, commit}: Props) {
  const [name,setName] = useState('');
  const [target,setTarget] = useState('');
  const headers = project.headings.filter(h => h.sectionMembers && !h.locked);
  const children = canvasLayers(project).filter(({data}) => !data.locked && selected.includes(data.id) && !('sectionMembers' in data && data.sectionMembers));
  return <>
    <p>{t('Drag the section name to move its contents. Collapse it to tidy the canvas.')}</p>
    <p className={hint}>{t('{0} unlocked objects will be included.', children.length)}</p>
    {headers.length > 0 && <select className={field} value={target} aria-label={t('Target section')} onChange={e => setTarget(e.target.value)}>
      <option value="">{t('New section')}</option>
      {headers.map(h => <option key={h.id} value={h.id}>{h.text}</option>)}
    </select>}
    {!target && <input aria-label={t('Section name')} placeholder={t('Section name')} className={field} value={name} onChange={e => setName(e.target.value)} />}
    <div className={actions}><Action primary disabled={!!target && !children.length} onClick={() => {
      const id = target || crypto.randomUUID();
      const next = createSection(project, selected, name.trim() || t('Section'), id);
      if (target) {
        const fresh = next.headings.pop()!;
        next.headings = next.headings.map(h => h.id === id ? { ...h, collapsed:false,
          sectionMembers: [...(h.sectionMembers || []), ...fresh.sectionMembers!] } : h);
      }
      commit(next, id);
    }}>{target ? t('Add to section') : t('Create section')}</Action></div>
  </>;
}

function Table(props: Props) {
  const { project, commit, copy } = props;
  const selected = selectedBoard(props);
  const existing = useMemo(() => readTable(selected), [selected]);
  const [text,setText] = useState(existing ?? '');
  const grid = useMemo(() => parseGrid(text), [text]);
  const isValid = !!grid.length && !!text.trim();
  const columns = grid[0]?.length ?? 0;
  const resize = (dr: number, dc: number) => setText(gridText(
    Array.from({length:grid.length+dr},(_,y) => Array.from({length:columns+dc},(_,x) => grid[y]?.[x] ?? ''))));
  return <>
    <textarea className={field + ' h-24 font-mono text-xs'} aria-label={t('Table data')}
      value={text} placeholder={t('Paste tab-separated cells or CSV')} onChange={e => setText(e.target.value)} />
    <div className={actions}>
      {([[1,0,t('Add row')],[-1,0,t('Remove row')],[0,1,t('Add column')],[0,-1,t('Remove column')]] as const)
        .map(([dr,dc,label]) => <Action key={label} onClick={() => resize(dr,dc)}
          disabled={!grid.length || grid.length+dr < 1 || columns+dc < 1 || grid.length+dr > 200 || columns+dc > 30}>{label}</Action>)}
    </div>
    {isValid && <div className="max-h-40 overflow-auto rounded-lg border border-black/10">
      <table className="w-full text-xs text-left"><tbody>{grid.map((row,i) =>
        <tr key={i} className="first:bg-[#F3F2EC] first:font-medium">{row.map((cell,j) =>
          <td key={j} className="px-2 py-1 border border-black/10 whitespace-pre">{cell}</td>)}</tr>)}</tbody></table>
    </div>}
    <p className={hint}>{t('Up to 200 rows and 30 columns. Reopen Table on the selected artboard to edit. Export it as HTML, PDF or PNG.')}</p>
    <div className={actions}>
      <Action disabled={!isValid} onClick={() => copy(gridText(grid, ','))}>{t('Copy CSV')}</Action>
      <Action primary disabled={!isValid || (!!existing && selected?.locked)} onClick={() => {
        const board = tableBoard(project, grid, existing ? selected : undefined);
        commit({ ...project, artboards: existing ? project.artboards.map(b => b.id === board.id ? board : b) : [...project.artboards,board] }, board.id);
      }}>{existing ? t('Update table') : t('Create table')}</Action>
    </div>
  </>;
}

function Routes({project, commit, play, selected}: Props) {
  const entries = useMemo(() => routeList(project), [project]);
  const [start,setStart] = useState(() => entries.find(x=>x.board.prototypeStart)?.board.id ??
    entries.find(x=>selected.includes(x.board.id))?.board.id ?? entries[0]?.board.id ?? '');
  return <>
    <label className="grid gap-1">{t('Presentation start')}
      <select aria-label={t('Presentation start')} value={start} className={field} onChange={e=>setStart(e.target.value)}>
        {entries.map(({page,board}) => <option key={board.id} value={board.id}>{page.name} / {board.title}</option>)}
      </select>
    </label>
    <div className="max-h-60 overflow-y-auto grid gap-3">
      {entries.map(({page,board,links}) => <div key={board.id}>
        <p className="font-medium text-sm">{page.name} / {board.title}</p>
        {!links.length && <p className={hint}>{t('No outgoing links')}</p>}
        {links.map(({id,target}) => <div key={id} className={target && !target.board.hidden ? hint : 'text-xs text-red-800'}>
          → {!target ? t('Missing target · {0}',id) : target.board.hidden ? t('Hidden target · {0}',target.board.title) :
            target.page.name + ' / ' + target.board.title}
        </div>)}
      </div>)}
    </div>
    <div className={actions}>
      <Action disabled={!start} onClick={() => commit(setPrototypeStart(project,start))}>{t('Set as start')}</Action>
      <Action primary disabled={!start} onClick={() => play(start)}>{t('Start presentation')}</Action>
    </div>
    <p className={hint}>{t('Use Back to retrace a link. Esc returns to the canvas.')}</p>
  </>;
}

function Shortcuts({focus}: { focus: CommandFocus }) {
  const [context,setContext] = useState(focus);
  const groups = {
    canvas: { label: t('Canvas'), rows: [['V / H', t('Select or pan')], ['T / A / S',t('Text, artboard or sticky note')],['N / ⇧N',t('Next or previous artboard')]] },
    object: { label: t('Canvas selection'), rows: [['← ↑ → ↓', t('Nudge by 1 px')],['⇧ + ← ↑ → ↓', t('Nudge by 10 px')],['F2',t('Rename artboard')],['Delete',t('Delete highlighted selection')]] },
    frame: { label: t('Artboard contents'), rows: [['Enter',t('Edit text or enter children')], ['⇧ Enter', t('Select parent')],['Tab / ⇧ Tab',t('Next or previous sibling')],['← ↑ → ↓', t('Nudge by 1 px')],['Delete',t('Delete highlighted selection')]] },
    layers: { label: t('Layers'), rows: [['Enter / Space',t('Select focused layer')]] },
    input: { label: t('Text input'), rows: [['⌘/Ctrl Z',t('Undo typing')],['Esc',t('Cancel rename')]] },
  };
  return <>
    <select className={field} aria-label={t('Shortcut context')} value={context} onChange={e => setContext(e.target.value as CommandFocus)}>
      {(Object.keys(groups) as CommandFocus[]).map(key => <option key={key} value={key}>{groups[key].label}</option>)}
    </select>
    {[...groups[context].rows, ['F6 / ⇧ F6',t('Cycle canvas, toolbar and inspector')],['⌘/Ctrl F',t('Find and replace')],['?',t('Keyboard shortcuts')]]
      .map(([keys,label]) => <p key={keys} className="flex justify-between gap-2">{label}<kbd className="shrink-0 rounded border border-black/15 px-2 py-0.5 text-xs">{keys}</kbd></p>)}
  </>;
}
