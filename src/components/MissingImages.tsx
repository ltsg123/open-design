import React, { useMemo, useState } from 'react';
import { t } from '../i18n';
import type { ArtboardItem } from '../types/design';
import { rasterData } from '../utils/importClipboard';

const placeholder = 'img[data-dc-missing-image="true"]:not([src])';

// Keep the document detached. Reading an import must not activate authored
// resources or scripts. Replacements go into the editable HTML only.
function parse(html: string) {
  const doc = document.implementation.createHTMLDocument('');
  doc.documentElement.innerHTML = html;
  return doc;
}

export function MissingImages({ board, onUpdate }: {
  board: ArtboardItem;
  onUpdate: (id: string, html: string) => void;
}) {
  const [error, setError] = useState(false);
  const current = React.useRef(board);
  current.current = board;
  const images = useMemo(() => Array.from(parse(board.html).querySelectorAll(placeholder),
    image => image.getAttribute('alt') || t("Missing image")), [board.html]);
  const replace = (input: HTMLInputElement, index: number) => {
    const file = input.files?.[0];
    if (!file || board.locked) return;
    input.value = '';
    setError(false);
    if (file.size > 4 * 1024 * 1024) { setError(true); return; }
    const reader = new FileReader();
    reader.onerror = () => setError(true);
    reader.onload = async () => {
      const src = String(reader.result);
      try {
        if (!rasterData(src)) throw Error('Unsupported image');
        const bitmap = await createImageBitmap(file);
        bitmap.close();
        // The selection, document or another replacement may have changed while decoding.
        if (!input.isConnected || current.current.html !== board.html || current.current.locked) return;
        const doc = parse(board.html);
        const image = doc.querySelectorAll(placeholder)[index];
        if (!image) return;
        image.removeAttribute('data-dc-missing-image');
        image.setAttribute('src', src);
        onUpdate(board.id, '<!doctype html>' + doc.documentElement.outerHTML);
      } catch { setError(true); }
    };
    reader.readAsDataURL(file);
  };
  if (!images.length) return null;
  return <section className="px-3 py-2.5 space-y-1.5 bg-[#FFF8EB] text-xs">
    <strong className="font-medium">{t("Missing images ({0})", images.length)}</strong>
    <p className="text-[11px] text-[#675645]">{board.locked
      ? t("Unlock this artboard to add images.") : t("Embed a local PNG, JPG, GIF or WebP up to 4 MB.")}</p>
    {images.map((alt, index) => <label key={index} className="flex items-center gap-1.5">
      <span className="flex-1 truncate" title={alt}>{index + 1}. {alt}</span>
      {!board.locked && <span className="cursor-pointer rounded border border-black/10 bg-white px-2 py-1 focus-within:ring-2">
        {t("Choose image")}
        <input className="sr-only" type="file" accept="image/png,image/jpeg,image/gif,image/webp"
          aria-label={t("Choose image for {0}", alt)} onChange={e => replace(e.currentTarget, index)} />
      </span>}
    </label>)}
    {error && <p role="alert" className="text-[#912F1B]">{t("Cannot read this image. Check the format and file size.")}</p>}
  </section>;
}
