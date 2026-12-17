import React, { useRef, useState } from 'react';
import { FilePlus2, FolderOpen, PanelsTopLeft } from 'lucide-react';
import { t } from '../i18n';
import { cleanArtboard } from '../utils/importClipboard';
import type { ArtboardItem } from '../types/design';

export type NewProject = 'blank' | 'example' | { board: ArtboardItem; notice: string };

export function StartProject({ onCreate }: { onCreate: (kind: NewProject) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  async function importFile(input: HTMLInputElement) {
    const source = input.files?.[0];
    if (!source) return;
    input.value = '';
    try {
      if (source.size > 4 * 1024 * 1024) throw new Error();
      const notices = new Set<string>();
      const html = cleanArtboard(await source.text(), notices);
      if (!html) throw new Error();
      const title = source.name.replace(/\.(?:html?|svg)$/i, '') || t("Artboard");
      onCreate({ board: { id: crypto.randomUUID(), title, sectionId: '', fileName: 'import.html',
        x: 0, y: 0, width: 1280, height: 900, kind: 'page', html, originalHtml: html,
        tweaks: {}, lineCount: html.split('\n').length }, notice: [...notices].join('\n') });
    } catch { setError(t("Choose a static HTML or SVG file under 4 MB.")); }
  }
  return <div className="grid w-full gap-0.5 text-left">
    {([
      ['blank', FilePlus2, t("New blank canvas")],
      ['example', PanelsTopLeft, t("Start with an example")],
      ['import', FolderOpen, t("Import HTML or SVG")],
    ] as const).map(([kind, Icon, label]) =>
      <button key={kind} type="button" onClick={() => {
        setError('');
        if (kind === 'import') file.current?.click();
        else onCreate(kind);
      }} className="flex items-center gap-2 w-full rounded-lg hover:bg-black/5 py-1.5 px-2.5 text-xs cursor-pointer">
        <Icon size={15} className="text-[#94543C]" />{label}
      </button>)}
    <input ref={file} hidden type="file" accept=".html,.htm,.svg" aria-label={t("Import HTML or SVG")} onChange={e => void importFile(e.currentTarget)} />
    <p className="px-2.5 text-[11px] text-[#73716A]">{t("Examples can be deleted. Imports keep static content only.")}</p>
    {error && <p className="px-2.5 text-xs text-red-800" role="alert">{error}</p>}
  </div>;
}
