import React, { useLayoutEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Trash2, X } from 'lucide-react';
import type { CanvasComment, DesignProject } from '../types/design';
import { t } from '../i18n';
import type { ReviewPanel } from './ProjectReview';
import { commentStatus } from './CanvasOverlays';
import { commentLocation, commentRequest, type ReviewItem, type SendComments } from '../utils/review';
import { commentTarget, getProjectPages } from '../utils/pageHelpers';

export type ReviewListState = { allPages: boolean; board: string; status: string; scroll: number };
type ThreadActions = {
  onCompare: (view: ReviewPanel) => void;
  onReply: (item: ReviewItem, text: string) => void;
};
type Props = ThreadActions & {
  project: DesignProject;
  previous?: ReviewListState;
  onJump: (item: ReviewItem, state: ReviewListState) => void;
  onSend?: SendComments;
  onCopy: (text: string) => Promise<boolean>;
  onChangeComment: (item: ReviewItem, next?: CanvasComment) => void;
  targetChanged: (comment: CanvasComment) => boolean;
  onReattach?: (comment: CanvasComment) => void;
  onClose: () => void;
};
const textButton = 'text-[#235bb4] hover:underline cursor-pointer disabled:text-[#747474] disabled:cursor-default';
const primary = 'bg-[#222220] text-white px-3 py-1.5 rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-default';
const field = 'min-w-0 w-full rounded-lg px-2 py-1.5 text-[12px] border border-black/10 bg-[#f9f9f7]';

export function CommentThread({ item, onCompare, onReply }: ThreadActions & { item: ReviewItem }) {
  const [draft, setDraft] = useState<string>();
  return <div className="text-[12px] space-y-1.5 mb-2">
    {item.comment.replies?.map(r => <div key={r.id} className="rounded-md px-2 py-1.5 bg-[#f6f5f1]">
      <span className="font-medium">{r.by === 'person' ? t('You') : 'AI'}</span>
      <span className="text-[#686660]"> · {new Date(r.at).toLocaleString()}</span>
      {r.changed === false && <div className="text-[#9c580c]">{t('No design change')}</div>}
      <div className="break-words whitespace-pre-wrap">{r.text}</div>
      {r.before && r.after && <button className={textButton} onClick={() =>
        onCompare({ tab: 'versions', before: r.before, after: r.after, boardId: r.artboardId })}>
        {t('Compare v{0} and v{1}', r.before, r.after)}
      </button>}
    </div>)}
    {draft === undefined ?
      <button className={textButton} onClick={() => setDraft('')}>{t('Reply')}</button> :
      <>
        <textarea autoFocus rows={2} aria-label={t('Reply to comment')} className={field} value={draft}
          onChange={e => setDraft(e.target.value)}/>
        <div className="flex items-center justify-end gap-3">
          <button className={textButton} onClick={() => setDraft(undefined)}>{t('Cancel')}</button>
          <button className={primary} disabled={!draft.trim()} onClick={() => {
            onReply(item, draft.trim());
            setDraft(undefined);
          }}>{t('Save reply')}</button>
        </div>
      </>}
  </div>;
}

export function AllCommentsDrawer({ project, previous, onJump, onSend, onCopy, onChangeComment,
  targetChanged, onReattach, onClose, onCompare, onReply }: Props) {
  const [allPages, setAllPages] = useState(previous?.allPages ?? false);
  const [board, setBoard] = useState(previous?.board ?? '');
  const [status, setStatus] = useState(previous?.status ?? 'open');
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (scroll.current && previous) scroll.current.scrollTop = previous.scroll; }, []);
  const pages = getProjectPages(project);
  const entries = pages.flatMap(page => page.comments.map(comment => {
    const item = { comment, pageId: page.id };
    const changed = page.id === project.activePageId ? targetChanged(comment)
      : Boolean(comment.detached || ((comment.artboardId || comment.layerId) && !commentTarget(page, comment)));
    const eligible = !comment.resolved && !changed && (!comment.delivery || comment.delivery === 'failed');
    return { page, item, changed, eligible, key: JSON.stringify([page.id, comment.id]) };
  }));
  const shown = entries.filter(({ item: { comment: c, pageId } }) =>
    (allPages || pageId === project.activePageId) && (!board || c.artboardId === board) &&
    (status === 'all' || (status === 'resolved' ? c.resolved : !c.resolved && (status === 'open' || status === (c.delivery ?? 'pending')))));
  const chosen = entries.filter(row => row.eligible && selected.includes(row.key));
  const items = chosen.map(row => row.item);
  const request = preview ? commentRequest(project, items) : '';
  const toggle = (key: string) => setSelected(list => list.includes(key) ? list.filter(k => k !== key) : [...list, key]);

  return <div data-review-list="" onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
    className="absolute right-3 top-[46px] w-[352px] max-w-[calc(100vw-24px)] max-h-[min(78vh,calc(100vh-64px))] text-xs bg-white border border-black/10 rounded-2xl shadow-xl flex flex-col overflow-hidden z-50">
    <div className="p-3 border-b border-black/10 space-y-2">
      <div className="flex items-center gap-2">
        <span className="font-semibold mr-auto">{preview ? t('Review request') : t('All comments')}</span>
        {!preview && (['open','all'] as const).map(v =>
          <button key={v} aria-pressed={status === v} onClick={() => setStatus(v)}
            className="px-2 py-1 cursor-pointer rounded-md hover:bg-black/5">{v === 'open' ? t('Open') : t('All')}</button>)}
        <button aria-label={t('Close comments')} className="p-1 cursor-pointer" onClick={onClose}><X size={14}/></button>
      </div>
      {!preview && <>
        <select className={field} aria-label={t('Comment pages')} value={allPages ? 'all' : 'current'}
          onChange={e => { setAllPages(e.target.value === 'all'); setBoard(''); }}>
          <option value="current">{t('Current page')}</option><option value="all">{t('All pages')}</option>
        </select>
        <div className="grid grid-cols-2 gap-2">
          <select className={field} aria-label={t('Filter by artboard')} value={board} onChange={e => setBoard(e.target.value)}>
            <option value="">{t('All artboards')}</option>
            {pages.filter(p => allPages || p.id === project.activePageId).map(p =>
              <optgroup key={p.id} label={p.name}>{p.artboards.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}</optgroup>)}
          </select>
          <select className={field} aria-label={t('Filter by status')} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="open">{t('Open')}</option><option value="all">{t('All')}</option>
            <option value="pending">{t('Pending')}</option><option value="sent">{t('Sent to AI')}</option>
            <option value="failed">{t('Send failed')}</option><option value="review">{t('Ready for review')}</option>
            <option value="resolved">{t('Resolved')}</option>
          </select>
        </div>
      </>}
    </div>
    <div ref={scroll} className="min-h-0 overflow-y-auto studio-scroll p-2.5 space-y-2">
      {preview ? <>
        {chosen.map(({ key, item }) => <div key={key} className="flex gap-2 justify-between">
          <span className="truncate">{item.comment.text}</span>
          <button className={textButton} onClick={() => toggle(key)}>{t('Exclude')}</button>
        </div>)}
        <pre className="p-2 text-[11.5px] leading-relaxed rounded-lg bg-[#f6f5f1] whitespace-pre-wrap break-words select-text">{request}</pre>
      </> : !shown.length ? <p className="py-8 text-center text-[#76736c]">{t('No comments yet')}</p> :
        shown.map(({ key, item, page, eligible, changed }) => {
          const c = item.comment;
          return <article key={key} data-thread={c.id} className="p-2.5 rounded-xl border border-black/10">
            <div className="flex items-center gap-2">
              {eligible && <input type="checkbox" aria-label={t('Select comment {0}', c.number)} checked={selected.includes(key)} onChange={() => toggle(key)} />}
              <span className="font-semibold text-[#3067bc]">#{c.number}</span>
              <span className="mr-auto min-w-0 truncate" title={commentLocation(page, c)}>{commentLocation(page, c)}</span>
              <button className="text-[#257545] cursor-pointer p-1" onClick={() =>
                onChangeComment(item, { ...c, resolved: !c.resolved, delivery: undefined })}
                title={c.resolved ? t('Reopen comment') : c.delivery === 'review' ? t('Confirm and resolve') : t('Resolve')}>
                {c.resolved ? <RotateCcw size={14}/> : <Check size={14}/>}
              </button>
              <button title={t('Delete comment')} className="cursor-pointer p-1 text-[#8d5042]" onClick={() => onChangeComment(item)}><Trash2 size={13}/></button>
            </div>
            <div className="text-[#696660] text-[11px]">{commentStatus(c)}
              {changed && <span className="text-[#ad412c]"> · {t('Target changed')}</span>}
            </div>
            <button className="text-left cursor-pointer hover:text-[#235bb4] break-words w-full py-2"
              onClick={() => onJump(item, { allPages, board, status, scroll: scroll.current?.scrollTop ?? 0 })}>
              <p>{c.text}</p>
            </button>
            <CommentThread item={item} onReply={onReply} onCompare={onCompare}/>
            {changed && !c.resolved && (onReattach && page.id === project.activePageId ?
              <button className={textButton} onClick={() => onReattach(c)}>{t('Attach to selection')}</button> :
              <span>{t('Select a new target, then reopen comments.')}</span>)}
            {eligible && onSend && <button className={primary} onClick={() => { void onSend([item]); onClose(); }}>
              {c.delivery === 'failed' ? t('Retry sending') : t('Send to AI for edits')}
            </button>}
          </article>;
        })}
    </div>
    {(items.length > 0 || preview) && <div className="border-t border-black/10 p-3 flex flex-wrap items-center justify-between gap-2">
      <button className={textButton} onClick={() => setPreview(!preview)}>
        {preview ? t('Back to comments') : t('Preview {0} selected', items.length)}
      </button>
      {preview && <button className={primary} disabled={sending || !items.length} onClick={async () => {
        setSending(true);
        try { if (await (onSend ? onSend(items) : onCopy(request))) onClose(); }
        finally { setSending(false); }
      }}>{onSend ? t('Send to current chat') : t('Copy request')}</button>}
    </div>}
  </div>;
}
