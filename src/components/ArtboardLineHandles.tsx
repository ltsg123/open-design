import { t } from '../i18n';
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ArtboardLineSelection } from '../types/design';
import { reshapeArtboardLine } from '../utils/artboardLine';

type End = 'start' | 'end';
type Edit = (geometry: ReturnType<typeof reshapeArtboardLine>, commit: boolean) => void;

export function ArtboardLineHandles({ line, onEdit }: { line: ArtboardLineSelection; onEdit: Edit }) {
  const layer = useRef<HTMLDivElement>(null);
  const shield = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; line: ArtboardLineSelection; endpoint: End; initialX: number; initialY: number;
    zoom: number; moved: boolean; edit: Edit } | null>(null);

  useLayoutEffect(() => {
    const box = layer.current!;
    const zoom = box.getBoundingClientRect().width / box.offsetWidth;
    box.style.setProperty('--line-handle-scale', String(zoom > 0 ? 1 / zoom : 1));
  });

  function cancel() {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    if (shield.current) shield.current.style.display = 'none';
    if (current.moved) current.edit(reshapeArtboardLine(current.line, current.endpoint, 0, 0), false);
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !drag.current) return;
      event.preventDefault();
      cancel();
    };
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', escape, true);
    return () => {
      cancel();
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', escape, true);
    };
  }, []);

  const update = (event: React.PointerEvent, commit: boolean) => {
    const d = drag.current;
    if (!d || event.pointerId !== d.pointer) return;
    const dx = event.clientX - d.initialX, dy = event.clientY - d.initialY;
    d.moved ||= Math.hypot(dx, dy) >= 3;
    if (commit) {
      drag.current = null;
      shield.current!.style.display = 'none';
    }
    if (d.moved) d.edit(reshapeArtboardLine(d.line, d.endpoint, dx / d.zoom, dy / d.zoom), commit);
  };

  return <><div ref={layer} className="absolute inset-0 pointer-events-none">
    {(['start', 'end'] as const).map(endpoint => <button key={endpoint} type="button" data-line-endpoint={endpoint}
      tabIndex={-1} aria-label={t("Move {0} endpoint", endpoint)}
      className="absolute w-[9px] h-[9px] border-[1.5px] border-[#3783BD] bg-white pointer-events-auto cursor-crosshair"
      style={{ left: line[endpoint].x, top: line[endpoint].y, transform: 'translate(-50%, -50%) scale(var(--line-handle-scale, 1))' }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || !layer.current || !shield.current) return;
        event.preventDefault();
        event.stopPropagation();
        const zoom = layer.current.getBoundingClientRect().width / layer.current.offsetWidth;
        drag.current = { endpoint, line, zoom, pointer: event.pointerId, initialX: event.clientX, initialY: event.clientY, moved: false, edit: onEdit };
        shield.current.style.display = 'block';
        shield.current.setPointerCapture(event.pointerId);
      }} />)}
  </div>
    {createPortal(<div ref={shield} aria-hidden className="fixed inset-0 cursor-crosshair"
      style={{ display: 'none', zIndex: 1000, touchAction: 'none' }}
      onPointerMove={e => update(e, false)} onPointerUp={e => update(e, true)}
      onPointerCancel={cancel} onLostPointerCapture={cancel} onClick={e => e.stopPropagation()} />, document.body)}
  </>;
}
