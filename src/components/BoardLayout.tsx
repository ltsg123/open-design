import React, { useEffect, useState } from 'react';
import type { ArtboardItem, LayoutGrid } from '../types/design';
import { buildArtboardSrcdoc, FRAME_SANDBOX } from '../utils/artboardFrame';
import { t } from '../i18n';
import { compactField, smallAction } from './StyleDetails';

const initialGrid: LayoutGrid = { visible: false, type: 'columns', count: 8, margin: 16, gap: 12 };
const fits = (board: ArtboardItem, grid: LayoutGrid) => {
  const size = grid.type === 'columns' ? board.width : grid.type === 'rows' ? board.height : Math.min(board.width, board.height);
  return grid.count >= 1 && grid.count <= 64 && grid.margin * 2 + grid.gap * (grid.count - 1) < size;
};

// Sibling of the iframe. Neither the DOM source nor exported artwork contains guides.
export function BoardGrid({ board }: { board: ArtboardItem }) {
  const grid = board.layoutGrid;
  if (!grid?.visible || !fits(board, grid)) return null;
  return <div aria-hidden="true" data-layout-grid={grid.type} className="absolute inset-0 pointer-events-none overflow-hidden">
    {(['columns', 'rows'] as const).filter(axis => grid.type === 'grid' || grid.type === axis).map(axis =>
      <div key={axis} className="absolute flex" style={{ inset: grid.margin, gap: grid.gap, flexDirection: axis === 'rows' ? 'column' : 'row' }}>
        {Array.from({ length: grid.count }, (_, i) => <i key={i} className="flex-1 bg-[#B22265]/10 outline outline-1 outline-[#B22265]/25" />)}
      </div>)}
  </div>;
}

export function BoardLayout({ board, boards, update }: {
  board: ArtboardItem; boards: ArtboardItem[]; update: (id: string, patch: Partial<ArtboardItem>) => void;
}) {
  const [height, setHeight] = useState<number | 'pending' | 'failed'>();
  const [destination, setDestination] = useState('');
  const [copied, setCopied] = useState('');
  const grid = board.layoutGrid || initialGrid;
  const target = boards.find(b => b.id === destination && !b.locked && b.id !== board.id);
  const change = (patch: Partial<LayoutGrid>) => {
    setCopied('');
    update(board.id, { layoutGrid: { ...grid, ...patch } });
  };
  useEffect(() => { setHeight(undefined); }, [board.width, board.height, board.html]);
  useEffect(() => {
    if (height !== 'pending') return;
    const frame = document.createElement('iframe');
    const loadId = crypto.randomUUID();
    frame.setAttribute('sandbox', FRAME_SANDBOX);
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    // A constant minimum viewport lets a short page shrink. Repeating the
    // action on 100vh sections does not feed the last result back into CSS.
    frame.style.cssText = `position:fixed;left:0;top:0;opacity:0;pointer-events:none;width:${board.width}px;height:180px;border:0`;
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.data?.dc !== loadId || event.data?.type !== 'contentHeight') return;
      const value = Number(event.data.height);
      setHeight(Number.isFinite(value) && value > 0 ? Math.max(180, Math.ceil(value)) : 'failed');
    };
    window.addEventListener('message', receive);
    const timer = setTimeout(() => setHeight('failed'), 8000);
    frame.srcdoc = buildArtboardSrcdoc(board.html, loadId, 'thumbnail', true);
    document.body.append(frame);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
    };
  }, [height, board.width, board.html]);

  return <fieldset className="px-3.5 py-2 text-[11.5px] space-y-2 min-w-0" disabled={board.locked}>
    <div className="flex flex-wrap items-center gap-2">
      <button className={smallAction} onClick={() => setHeight('pending')} disabled={height === 'pending'}>
        {height === 'pending' ? t('Measuring content…') : t('Fit height to content')}
      </button>
      {height === 'failed' && <span role="alert">{t('Unable to measure this artboard.')}</span>}
      {typeof height === 'number' && <>
        <output>{board.width} × {board.height} → {board.width} × {height} px</output>
        <button className={smallAction} disabled={board.height === height} onClick={() => update(board.id, { height })}>{t('Apply height')}</button>
        <button className={smallAction} onClick={() => setHeight(undefined)}>{t('Cancel')}</button>
      </>}
    </div>
    <details className="space-y-2">
      <summary className="font-semibold cursor-pointer">{t('Layout grid')}</summary>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={grid.visible} onChange={e => change({ visible: e.target.checked })}/>{t('Show grid')}
      </label>
      <select aria-label={t('Grid type')} className={compactField} value={grid.type} onChange={e => change({ type: e.target.value as LayoutGrid['type'] })}>
        <option value="columns">{t('Columns')}</option><option value="rows">{t('Rows')}</option><option value="grid">{t('Grid')}</option>
      </select>
      <div className="grid grid-cols-3 gap-2">
        {(['count', 'margin', 'gap'] as const).map((key, i) => <label key={key} className="min-w-0">
          {[t('Count'), t('Margin'), t('Gutter')][i]}
          <input type="number" className={compactField} min={key === 'count' ? 1 : 0} max={key === 'count' ? 64 : undefined}
            value={grid[key]} onChange={e => change({ [key]: Math.max(key === 'count' ? 1 : 0, Math.min(key === 'count' ? 64 : 10000, Math.round(Number(e.target.value)))) })}/>
        </label>)}
      </div>
      <div className="flex gap-2">
        <select className={compactField + ' flex-1'} aria-label={t('Copy grid to')} value={destination} onChange={e => { setCopied(''); setDestination(e.target.value); }}>
          <option value="">{t('Choose an artboard')}</option>
          {boards.filter(b => b.id !== board.id && !b.locked).map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select>
        <button className={smallAction} disabled={!target || !fits(target, grid)} onClick={() => {
          if (!target) return;
          update(target.id, { layoutGrid: { ...grid } });
          setCopied(target.title);
        }}>{t('Copy grid')}</button>
      </div>
      {copied && <p role="status">{t('Grid copied to {0}', copied)}</p>}
      {(!fits(board, grid) || (target && !fits(target, grid))) && <p role="alert">{t('Grid spacing exceeds the artboard size.')}</p>}
    </details>
  </fieldset>;
}
