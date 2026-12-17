import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { t } from '../i18n';
import type { ArtboardItem, DesignProject } from '../types/design';
import type { Checkpoint, Handoff, HistoryService } from '../types/review';
import { getProjectPages } from '../utils/pageHelpers';
import { handoffFor } from '../utils/review';
import { ArtboardThumb } from './ArtboardThumb';

export const reviewTabs = {
  versions: 'Version history',
  protection: 'Protect manual edits',
  duplicate: 'Duplicate project',
  handoff: 'Implementation handoff',
} as const;
export type ReviewPanel = { tab: keyof typeof reviewTabs; before?: number; after?: number; boardId?: string };
const primary = 'rounded-lg bg-[#21211f] text-white py-2 px-3 cursor-pointer disabled:cursor-default disabled:opacity-45';
const soft = 'rounded-lg border border-black/10 bg-white py-1.5 px-3 hover:bg-[#f5f4ef] cursor-pointer disabled:opacity-45';
const field = 'block w-full mt-1 rounded-md border border-black/10 bg-white px-2 py-1.5 text-[12px]';
const kinds = { manual: 'Manual', assistant: 'Before AI edits', edit: 'Before editing', result: 'AI result', restore: 'Before restore' } as const;

function BoardChecklist({ project, value, onSelection }: {
  project: DesignProject; value: string[]; onSelection: (ids: string[]) => void;
}) {
  const toggle = (ids: string[], checked: boolean) => onSelection(checked
    ? [...new Set([...value, ...ids])] : value.filter(id => !ids.includes(id)));
  return <div className="max-h-[32vh] overflow-y-auto studio-scroll border border-black/10 rounded-xl bg-white divide-y divide-black/5">
    {getProjectPages(project).map(page => {
      const ids = page.artboards.map(b => b.id);
      if (!ids.length) return null;
      return <div className="p-3 space-y-1" key={page.id}>
        <label className="font-semibold flex gap-2 items-center"><input type="checkbox" aria-label={t('Select page {0}', page.name)}
          checked={ids.every(id => value.includes(id))} onChange={e => toggle(ids, e.target.checked)} />{page.name}</label>
        {page.artboards.map(board => <label key={board.id} className="flex items-center gap-2 pl-5">
          <input type="checkbox" aria-label={t('Select artboard {0}', board.title)} checked={value.includes(board.id)}
            onChange={e => toggle([board.id], e.target.checked)} />
          <span className="truncate">{board.title}{board.hidden ? ' · ' + t('Hidden') : ''}</span>
          <span className="ml-auto text-[#736e67]">{board.width}×{board.height}</span>
        </label>)}
      </div>;
    })}
  </div>;
}

function Preview({ board }: { board?: ArtboardItem }) {
  if (!board) return <div className="p-3 text-[#736e67]">{t('Not in this version')}</div>;
  const scale = Math.min(1, 246 / board.width, 148 / board.height);
  return <div className="min-w-0 text-xs">
    <p className="truncate">{board.title} · {board.width}×{board.height}</p>
    <div ref={node => { if (node) node.inert = true; }} className="bg-[#f4f3ef] h-[156px] rounded-lg overflow-hidden mt-1 flex items-center justify-center">
      <div data-checkpoint-preview="" className="shrink-0 overflow-hidden" style={{ width: board.width * scale, height: board.height * scale }}>
        <ArtboardThumb html={board.html} width={board.width * scale} height={board.height * scale} virtualWidth={board.width} interactive={false} />
      </div>
    </div>
  </div>;
}

function boardMap(project: DesignProject) {
  return new Map(getProjectPages(project).flatMap(page => page.artboards.map(b => [b.id, { name: page.name, board: b }] as const)));
}

function differences(before: DesignProject, after: DesignProject) {
  const a = boardMap(before), b = boardMap(after);
  return Array.from(new Set([...a.keys(), ...b.keys()])).filter(id => {
    const left = a.get(id), right = b.get(id);
    if (!left || !right) return true;
    const comparable = ({ htmlVersion, agentVersion, lineCount, originalHtml, originalFrameStyle, originalTweaks, ...board }: ArtboardItem) => board;
    return left.name !== right.name || JSON.stringify(comparable(left.board)) !== JSON.stringify(comparable(right.board));
  }).map(id => ({ id, from: a.get(id), to: b.get(id) }));
}

type Props = {
  project: DesignProject;
  selected: string[];
  request: ReviewPanel;
  history: HistoryService;
  onExit: () => void;
  onOpenCopy: (id: string) => void;
  onSetGuard: (value: DesignProject['aiGuard']) => void;
  copyText: (text: string) => Promise<boolean>;
};

export function ProjectReview({ project, selected, request, history, onExit, onOpenCopy, onSetGuard, copyText }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const tab = request.tab;
  const [entries, setEntries] = useState<Checkpoint[]>([]);
  const [oldRevision, setOldRevision] = useState(request.before);
  const [newRevision, setNewRevision] = useState(request.after);
  const [versions, setVersions] = useState<[DesignProject, DesignProject]>();
  const [confirm, setConfirm] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [include, setInclude] = useState(false);
  const [handoff, setHandoff] = useState<Handoff>();
  const picked = useRef(false);
  const [guard, setGuard] = useState(project.aiGuard ?? { position: false, copy: false, colors: false });
  const [limited, setLimited] = useState(!!project.aiGuard?.artboardIds);
  const available = boardMap(project);
  const [ids, setIds] = useState(() =>
    (tab === 'protection' && project.aiGuard?.artboardIds || (selected.length ? selected : project.artboards.filter(b => !b.hidden).map(b => b.id)))
      .filter(id => available.has(id)));
  const revision = project.revision ?? 0;
  const selectionChanged = handoff && (handoff.artboardIds.length !== ids.length || handoff.artboardIds.some(id => !ids.includes(id)));
  const left = oldRevision ?? entries.find(x => x.revision < revision && x.kind !== 'result')?.revision ?? entries[0]?.revision;
  const right = newRevision ?? revision;
  const changes = versions ? differences(...versions) : [];
  changes.sort((a, b) => Number(b.id === request.boardId) - Number(a.id === request.boardId));
  const failed = () => setNotice(t('Could not complete this action. Reopen the panel to check the current version.'));

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (tab !== 'versions' && tab !== 'handoff') return;
    let live = true;
    history({ action: 'list' }).then(result => {
      if (!live) return;
      setEntries(result.entries ?? []);
      setHandoff(result.handoff);
      if (tab === 'handoff' && result.handoff && !picked.current) setIds(result.handoff.artboardIds.filter(id => available.has(id)));
    }).catch(() => { if (live) failed(); });
    return () => { live = false; };
  }, [history, revision, tab]);
  useEffect(() => {
    if (left === undefined || tab !== 'versions') return;
    let live = true;
    setVersions(undefined);
    setConfirm('');
    const get = async (n: number) => (await history({ action: 'read', revision: n })).snapshot!;
    Promise.all([get(left), get(right)]).then(pair => { if (live) setVersions(pair); })
      .catch(() => { if (live) failed(); });
    return () => { live = false; };
  }, [history, left, right, tab]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try { await task(); } catch { failed(); } finally { setBusy(false); }
  }
  const selectRevision = (label: string, value: number | undefined, select: (n: number) => void) =>
    <label className="min-w-0">{label}
      <select aria-label={label} className={field} value={value ?? ''} onChange={e => select(Number(e.target.value))}>
        {entries.map(entry => <option key={entry.revision} value={entry.revision}>
          v{entry.revision} · {t(kinds[entry.kind])} · {new Date(entry.at).toLocaleString()}
        </option>)}
        {!entries.some(e => e.revision === revision) && <option value={revision}>v{revision} · {t('Current')}</option>}
      </select>
    </label>;
  const duplicate = <div className="flex flex-wrap gap-3 items-center justify-between">
    <label className="flex items-center gap-2"><input type="checkbox" checked={include}
      onChange={event => setInclude(event.target.checked)} />{t('Include comments and replies')}</label>
    <button disabled={busy || (tab === 'versions' && !left)} className={primary} onClick={() => run(async () => {
      const result = await history({ action: 'duplicate', includeComments: include, revision: tab === 'versions' ? left! : revision });
      if (!result.copyId) throw Error('No copy');
      onExit();
      onOpenCopy(result.copyId);
    })}>{tab === 'duplicate' ? t('Create independent copy') : t('Open v{0} as a copy', left ?? '—')}</button>
  </div>;
  return <dialog ref={dialog} aria-label={t(reviewTabs[tab])} onCancel={onExit}
    className="m-auto rounded-2xl w-[620px] max-w-[calc(100vw-24px)] max-h-[88vh] bg-white shadow-xl text-[13px] text-[#242320] backdrop:bg-black/25 overflow-auto studio-scroll">
    <div className="sticky top-0 z-10 bg-white flex items-center gap-2 p-4 border-b border-black/10">
      <div className="min-w-0 flex-1">
        <p className="text-xs truncate text-[#6e6b64]">{project.canvasTitle} · v{revision}</p>
        <h2 className="font-semibold text-[16px] mt-1">{t(reviewTabs[tab])}</h2>
      </div>
      <button aria-label={t('Close')} className={soft} onClick={onExit}><X size={15}/></button>
    </div>
    <div className="p-4 space-y-4">
      {notice && <p role="status" className="rounded-lg px-3 py-2 bg-amber-50 text-amber-900">{notice}</p>}
      {tab === 'duplicate' && <>
        <p>{t('Copy every page and board, including hidden items. Publishing settings, chat links and version history stay with this project.')}</p>
        {duplicate}
      </>}
      {tab === 'versions' && <>
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <span>{t('{0} local checkpoints · {1} KB', entries.length, Math.ceil(entries.reduce((n, e) => n + e.bytes, 0) / 1024))}</span>
          <button className={soft} disabled={busy} onClick={() => run(async () => {
            const result = await history({ action: 'save' });
            setEntries(result.entries ?? []);
            setNotice(t('Saved a local checkpoint for v{0}', result.entries?.[0]?.revision));
          })}>{t('Save checkpoint')}</button>
        </div>
        {!!entries.length && <>
          <div className="grid grid-cols-2 gap-3">
            {selectRevision(t('Before'), left, setOldRevision)}
            {selectRevision(t('After'), right, setNewRevision)}
          </div>
          {duplicate}
          {versions && <p className="text-[12px] font-semibold">{changes.length === 1 ? t('1 changed artboard') : t('{0} changed artboards', changes.length)}</p>}
          {changes.map(({ id, from, to }) => <section key={id} className="border-t border-black/10 pt-3 space-y-2">
            <div className="flex flex-wrap gap-2 justify-between items-center">
              <p>{to?.name ?? from?.name} / {to?.board.title ?? from?.board.title}</p>
              {from && available.has(id) && left !== revision &&
                <button className={soft} disabled={busy} onClick={() => {
                  if (confirm !== id) { setConfirm(id); return; }
                  run(async () => {
                    await history({ action: 'restore', revision: left!, expectedRevision: revision, artboardId: id });
                    onExit();
                  });
                }}>{confirm === id ? t('Confirm restore to current project') : t('Restore only this board')}</button>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Preview board={from?.board}/><Preview board={to?.board}/>
            </div>
          </section>)}
        </>}
      </>}
      {tab === 'protection' && <>
        <p>{t('Apply to AI updates until changed. Incompatible edits will be rejected. Manual edits remain available.')}</p>
        <div className="flex flex-wrap gap-4">
          {(['position','copy','colors'] as const).map(k => <label key={k} className="flex gap-2 items-center">
            <input type="checkbox" checked={guard[k]} onChange={e => setGuard({ ...guard, [k]: e.target.checked })}/>
            {k === 'position' ? t('Keep positions') : k === 'copy' ? t('Keep wording') : t('Keep colors')}
          </label>)}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={limited}
          onChange={e => setLimited(e.target.checked)} />{t('Only allow edits to these boards')}</label>
        {limited && <BoardChecklist project={project} value={ids} onSelection={setIds}/>}
        <button className={primary} disabled={limited && !ids.length} onClick={() => {
          onSetGuard(limited || guard.position || guard.copy || guard.colors ? { ...guard, artboardIds: limited ? ids : undefined } : undefined);
          onExit();
        }}>{t('Apply edit protection')}</button>
      </>}
      {tab === 'handoff' && <>
        <p>{t('Include selected artboards, page notes, decisions and open questions. Review before copying.')}</p>
        <BoardChecklist project={project} value={ids} onSelection={next => { picked.current = true; setIds(next); }}/>
        <div className="flex gap-2 flex-wrap">
          <button className={primary} disabled={!ids.length || busy} onClick={() => run(async () => {
            const result = await history({ action: 'handoff', handoff: handoffFor(project, ids) });
            setHandoff(result.handoff);
          })}>{t('Generate handoff')}</button>
          {handoff && <button className={soft} disabled={handoff.revision !== revision || selectionChanged} onClick={async () => {
            setNotice(await copyText(handoff.markdown) ? t('Copied handoff') : t('Copy failed. Check clipboard access.'));
          }}>{t('Copy handoff')}</button>}
        </div>
        {handoff && <>
          {handoff.revision !== revision && <p role="alert" className="text-amber-800">{t('This handoff is from v{0}. Regenerate it for v{1}.', handoff.revision, revision)}</p>}
          {handoff.revision === revision && selectionChanged && <p role="alert" className="text-amber-800">{t('Selection changed. Regenerate the handoff before copying.')}</p>}
          <pre className="bg-[#f6f5f0] text-[12px] leading-5 rounded-lg p-3 whitespace-pre-wrap break-words select-text">{handoff.markdown}</pre>
        </>}
      </>}
    </div>
  </dialog>;
}
