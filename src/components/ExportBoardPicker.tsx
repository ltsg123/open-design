import { t } from '../i18n';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { ArtboardItem } from '../types/design';
import { linkedAssetCount } from '../utils/exportAssets';
import { ArtboardThumb } from './ArtboardThumb';

import type { PdfPaper, PreviewTools } from '../utils/outputOptions';
import { PdfSummary } from './OutputPreview';

interface Props {
  pages: PreviewTools['pages'];
  boards: ArtboardItem[];
  selectedIds: string[];
  pageName: string;
  format: 'png' | 'pdf' | 'delivery';
  onCancel: () => void;
  onExport: (boards: ArtboardItem[], scale: 1 | 2, paper?: PdfPaper) => void;
}

export function ExportBoardPicker({ boards, pageName, selectedIds, format, onCancel, onExport, pages }: Props) {
  const [paper, setPaper] = useState<PdfPaper>('a4');
  const [checked, setChecked] = useState(() => new Set(selectedIds.length ? selectedIds : boards.map(b => b.id)));
  const [scale, setScale] = useState<1 | 2>(2);
  const viewport = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    cancel.current?.focus();
    const measure = () => {
      if (viewport.current) setArea({ w: viewport.current.clientWidth, h: viewport.current.clientHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || document.querySelector('dialog[open]')) return;
      // Keep canvas editing shortcuts from reaching the artboards behind the picker.
      if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
      if (!['Tab', 'Enter', ' '].includes(e.key)) e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', keydown, true);
    return () => window.removeEventListener('keydown', keydown, true);
  }, [onCancel]);

  const chosen = boards.filter(b => checked.has(b.id));
  const linked = React.useMemo(() => format === 'delivery'
    ? boards.filter(board => checked.has(board.id) && linkedAssetCount(board.html) > 0).map(board => board.title)
    : [], [boards, checked, format]);
  const missing = chosen.filter(board => board.html.includes('data-dc-missing-image')).map(board => board.title);
  const all = chosen.length === boards.length;
  const minX = Math.min(...boards.map(b => b.x));
  const minY = Math.min(...boards.map(b => b.y));
  const worldWidth = Math.max(1, ...boards.map(b => b.x + b.width - minX));
  const worldHeight = Math.max(1, ...boards.map(b => b.y + b.height - minY));
  const zoom = Math.max(.001, Math.min((area.w - 40) / worldWidth, (area.h - 56) / worldHeight, 1));
  const padX = (area.w - worldWidth * zoom) / 2;
  const padY = Math.max(28, (area.h - worldHeight * zoom) / 2);
  const btn = 'rounded-md px-2.5 h-7 text-xs hover:bg-[#F2F2F0] cursor-pointer';
  const title = format === 'delivery' ? t("Delivery ZIP") : format === 'png' ? t("Choose artboards to export") : t("Choose artboards to include");
  return <section role="dialog" aria-label={title} aria-modal="true" data-export-picker=""
    className="absolute inset-x-0 top-[44px] bottom-0 z-[70] bg-[#ECECEB] flex flex-col items-center overflow-hidden">
    <div role="toolbar" aria-label={title} className="mt-3 mx-3 p-1.5 bg-white border border-black/10 rounded-xl shadow-md flex justify-center items-center flex-wrap gap-1 text-[13px]">
      <strong className="px-2 font-medium">{title}</strong>
      {format === 'pdf' && <select value={paper} aria-label={t("Paper size")} className="h-7 px-2 rounded-md bg-[#F3F3F1] text-xs max-w-[62vw]" onChange={e=>setPaper(e.target.value as PdfPaper)}>
        <option value="artboard">{t("Original size · one page each")}</option>
        <option value="a4">{t("A4 · paginated")}</option><option value="letter">{t("Letter · paginated")}</option>
      </select>}
      {format === 'png' && <div role="group" aria-label={t("Image scale")} className="rounded-md bg-[#F1F1EF] flex p-0.5">
        {([1, 2] as const).map(n => <button key={n} aria-pressed={scale === n} onClick={() => setScale(n)} className={`px-2.5 h-6 rounded-[5px] text-xs cursor-pointer ${scale === n ? 'bg-white shadow-sm' : ''}`}>{n}×</button>)}
      </div>}
      <button className={btn} disabled={all} onClick={() => setChecked(new Set(boards.map(b => b.id)))}>{t("Select all")}</button>
      <button ref={cancel} className={btn} onClick={onCancel}>{t("Cancel")}</button>
      <button disabled={!chosen.length} onClick={() => onExport(chosen, scale, paper)}
        className="rounded-md px-3 h-7 bg-[#222220] hover:bg-[#393937] text-white disabled:opacity-40 text-xs font-medium cursor-pointer">
        {format === 'delivery' ? t("Export {0} of {1} as HTML", chosen.length, boards.length)
          : format === 'png' ? t("Export {0} of {1} as PNG", chosen.length, boards.length) : t("Export {0} as PDF", chosen.length)}
      </button>
    </div>
    {format === 'pdf' && <PdfSummary paper={paper} boards={chosen} pages={pages}/>}
    {format === 'delivery' && (
      <div className="mx-3 mt-2 max-w-[92%] max-h-[24%] overflow-auto text-center text-xs text-[#555550] [overflow-wrap:anywhere]">
        <p>{t("{0} · Current HTML and scripts only. No project history or comments.", pageName)}</p>
        {linked.length > 0 && <p role="status" className="mt-1 font-medium text-[#88451C]">
          {t("Linked files are not included. Check {0}.", linked.join(', '))}
        </p>}
      </div>
    )}
    {missing.length > 0 && <p role="status" className="mx-3 mt-1 text-center overflow-auto max-h-[16%] text-xs text-[#88451C]">
      {t("Images missing in {0}. Add them in Properties.", missing.join(', '))}
    </p>}
    <div ref={viewport} className="flex-1 min-h-0 relative w-full">
      {area.w > 0 && boards.map(b => {
        const selected = checked.has(b.id);
        return <div key={b.id} className="absolute" style={{ left: padX + (b.x - minX) * zoom, top: padY + (b.y - minY) * zoom, width: b.width * zoom, height: b.height * zoom }}>
          <span className="absolute bottom-full mb-1 truncate max-w-full text-[11px] text-[#65645F]">{b.title}</span>
          <div aria-hidden="true" ref={node => { if (node) node.inert = true; }} className={`pointer-events-none h-full overflow-hidden rounded-sm bg-white ${selected ? 'outline-2 outline-[#4682CE]' : 'opacity-40'}`}>
            <ArtboardThumb html={b.html} width={b.width * zoom} height={b.height * zoom} virtualWidth={b.width} interactive={false} />
          </div>
          <button type="button" role="checkbox" aria-checked={selected} aria-label={b.title} onClick={() => {
            setChecked(prev => { const next = new Set(prev); if (next.has(b.id)) next.delete(b.id); else next.add(b.id); return next; });
          }} className="absolute inset-0 cursor-pointer">
            <span className={`absolute top-2 left-2 w-5 h-5 grid place-items-center rounded-full border shadow-sm ${selected ? 'bg-[#3376CB] border-white text-white' : 'bg-white border-[#B5B5B2]'}`}>{selected && <Check size={13}/>}</span>
          </button>
        </div>;
      })}
    </div>
  </section>;
}
