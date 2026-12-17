import React, { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import type { ArtboardItem, SelectedElementInfo } from '../types/design';
import { exportSelectionSelector, type CropOptions, type PdfPaper, type PreviewTools } from '../utils/outputOptions';
import { t } from '../i18n';

export function CropExport({ board, element, crop }: {
  board: ArtboardItem; element: SelectedElementInfo; crop: PreviewTools['crop'];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<CropOptions>({ format: 'png', scale: 2, background: '#ffffff' });
  const [preview, setPreview] = useState<{data?: string; size?: string; error?: string}>({});
  const selector = exportSelectionSelector(element.selectors);
  const large = element.rect.width * element.rect.height * options.scale ** 2 > 200_000_000;
  useEffect(() => {
    if (!open || !selector) return;
    let current = true;
    setPreview({});
    if (large) return;
    const timer = window.setTimeout(async () => {
      try {
        const data = await crop(board, selector, options, false);
        if (!current) return;
        const image = new Image();
        image.src = data;
        await image.decode();
        if (current) setPreview({data, size: image.naturalWidth + ' × ' + image.naturalHeight + ' px'});
      } catch (e) {
        if (current) setPreview({error: e instanceof Error ? e.message : t("Export failed")});
      }
    }, 180);
    return () => { current = false; clearTimeout(timer); };
  }, [board.html, board.width, board.height, selector, options, open, large, crop]);
  return <>
    <button type="button" className="flex items-center gap-2 px-3 py-2 text-xs font-medium hover:bg-black/5 rounded-md cursor-pointer" onClick={() => {
      dialog.current?.showModal(); setOpen(true);
    }}><Download size={14}/>{t("Export selection")}</button>
    <dialog ref={dialog} onClose={() => setOpen(false)} aria-label={t("Export selection")}
      className="m-auto rounded-2xl shadow-xl w-[min(480px,94vw)] max-h-[94dvh] text-[13px] text-[#21211f] backdrop:bg-black/25 border border-black/10 p-4"
      onKeyDown={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()}>
      <div className="flex items-center justify-between mb-3"><strong>{t("Export selection")}</strong>
        <button type="button" className="p-1 cursor-pointer" aria-label={t("Close crop preview")} onClick={() => dialog.current?.close()}><X size={16}/></button>
      </div>
      <div className="grid place-items-center h-[min(40dvh,320px)] overflow-hidden rounded-lg text-xs"
        style={{background:'repeating-conic-gradient(#eee 0% 25%,#fff 0% 50%) 0 0 / 18px 18px'}}>
        {preview.data && !large ? <img alt={t("Selection preview")} className="object-contain w-full h-full min-h-0" src={preview.data}/> :
          <span className="bg-white p-2">{large ? t("Reduce the scale below 200 megapixels.") : preview.error || t("Preparing file…")}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2 my-3">
        <select aria-label={t("File format")} value={options.format} className="rounded-lg bg-black/5 p-2" onChange={e=>setOptions({...options,format:e.target.value as CropOptions['format']})}>
          <option value="png">PNG</option><option value="jpeg">JPEG</option>
        </select>
        <select aria-label={t("Image scale")} value={options.scale} className="rounded-lg bg-black/5 p-2" onChange={e=>setOptions({...options,scale:Number(e.target.value) as CropOptions['scale']})}>
          {[.5,1,2,4].map(n=><option key={n} value={n}>{n}×</option>)}
        </select>
        {options.format === 'jpeg' && <label className="inline-flex gap-1 items-center">{t("JPEG background")}<input type="color" aria-label={t("JPEG background")} className="size-7"
          value={options.background} onChange={e=>setOptions({...options,background:e.target.value})}/></label>}
      </div>
      <div className="flex justify-between items-center gap-2">
        <output className="tabular-nums text-[#575653]">{preview.size}</output>
        <button type="button" disabled={!preview.data || large} className="text-white bg-[#222220] disabled:opacity-40 rounded-lg px-4 py-2 cursor-pointer"
          onClick={async () => { if (await crop(board, selector, options, true)) dialog.current?.close(); }}>{t("Save image")}</button>
      </div>
    </dialog>
  </>;
}

export function PdfSummary({ boards, paper, pages }: {boards: ArtboardItem[]; paper: PdfPaper; pages: PreviewTools['pages']}) {
  const [state, setState] = useState<{ counts?: number[]; error?: string; busy?: boolean }>({});
  const ordered = [...boards].sort((a,b)=>a.y-b.y || a.x-b.x);
  const sequence = useRef(0);
  useEffect(() => {
    sequence.current++;
    setState({});
    return () => { sequence.current++; };
  }, [paper, JSON.stringify(ordered.map(b => [b.id,b.htmlVersion,b.width,b.height]))]);
  const counts = paper === 'artboard' ? ordered.map(()=>1) : state.counts;
  async function countPages() {
    const id = ++sequence.current;
    setState({busy:true});
    const counts: number[] = [];
    try {
      for (const b of ordered) {
        counts.push(await pages(b,paper));
        if (id !== sequence.current) return;
      }
      setState({counts});
    } catch(e) { if (id === sequence.current) setState({error: e instanceof Error ? e.message : t("Export failed")}); }
  }
  return <div className="mt-2 max-w-[94%] max-h-[20%] overflow-auto rounded-lg bg-white/80 px-3 py-1.5 text-xs text-[#454541]">
    <div className="flex flex-wrap items-center gap-2">
      {counts ? <output>{t("{0} PDF pages",counts.reduce((a,b)=>a+b,0))}</output> :
        <button disabled={!boards.length || state.busy} className="underline cursor-pointer disabled:opacity-50" onClick={countPages}>
          {state.busy ? t("Preparing file…") : t("Check page count")}</button>}
      {ordered.map((b,i)=><span key={b.id}>{i+1}. {b.title} · {b.width} × {b.height}{counts && ' · '+t("{0} pp.", counts[i])}</span>)}
      {state.error && <span role="alert">{state.error}</span>}
    </div>
  </div>;
}
