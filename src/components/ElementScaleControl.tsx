import { t } from '../i18n';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import type { ElementRect } from '../types/design';
import type { BoxResize, ResizePhase, ScaleOffset } from '../utils/artboardFrame';
import { ScreenOverlay } from './ScreenOverlay';

const handles = [
  { name: 'top left', x: 0, y: 0, cursor: 'nwse-resize' },
  { name: 'top', x: 0.5, y: 0, cursor: 'ns-resize' },
  { name: 'top right', x: 1, y: 0, cursor: 'nesw-resize' },
  { name: 'right', x: 1, y: 0.5, cursor: 'ew-resize' },
  { name: 'bottom right', x: 1, y: 1, cursor: 'nwse-resize' },
  { name: 'bottom', x: 0.5, y: 1, cursor: 'ns-resize' },
  { name: 'bottom left', x: 0, y: 1, cursor: 'nesw-resize' },
  { name: 'left', x: 0, y: 0.5, cursor: 'ew-resize' },
] as const;

type Handle = typeof handles[number];
type HandleDrag = {
  start: (event: PointerEvent, handle: Handle, bounds: DOMRect) => void;
  move: (event: PointerEvent, handle: Handle) => void;
  end: (commit: boolean) => void;
};

/** The outline follows the frame. Handles and their hit targets keep their on-screen size at any zoom. */
export function ElementSelectionBounds({ rect, memberRects, zoom, edges = false, drag, onResize, onElementMenu, hideHandles = false }: {
  rect: ElementRect;
  memberRects?: ElementRect[];
  zoom: number;
  edges?: boolean;
  drag?: HandleDrag;
  onResize?: (resize: BoxResize, phase: ResizePhase) => void;
  onElementMenu?: (x: number, y: number) => void;
  hideHandles?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shield = useRef<HTMLDivElement>(null);
  const cancelDrag = useRef<(() => void) | null>(null);
  const resizeStart = useRef<{ x: number; y: number; bounds: DOMRect; value: BoxResize } | null>(null);
  useEffect(() => () => cancelDrag.current?.(), []);
  const gesture: HandleDrag | undefined = onResize ? {
    start(e, handle, bounds) {
      resizeStart.current = { x: e.clientX, y: e.clientY, bounds,
        value: { xFactor: 1, yFactor: 1, fromLeft: handle.x === 0, fromTop: handle.y === 0 } };
    },
    move(e, handle) {
      const start = resizeStart.current;
      if (!start) {
        return;
      }
      const { width, height } = start.bounds;
      start.value.xFactor = Math.max(1, width + (e.clientX - start.x) * (2 * handle.x - 1)) / width;
      start.value.yFactor = Math.max(1, height + (e.clientY - start.y) * (2 * handle.y - 1)) / height;
      onResize(start.value, 'preview');
    },
    end(commit) {
      if (resizeStart.current) {
        onResize(resizeStart.current.value, commit ? 'commit' : 'cancel');
        resizeStart.current = null;
      }
    },
  } : drag;
  const outline = `inset 0 0 0 ${1 / zoom}px #2563eb`;
  return <><div data-inner-bounds="" ref={box} style={{ position: 'absolute', ...rect, boxShadow: outline, pointerEvents: 'none', zIndex: 5 }}
    onContextMenu={e => {
      if (!onElementMenu) return;
      e.preventDefault();
      e.stopPropagation();
      onElementMenu(e.clientX, e.clientY);
    }}>
    {memberRects?.map((member, i) => <span key={i} aria-hidden style={{
      position: 'absolute', left: member.left - rect.left, top: member.top - rect.top,
      width: member.width, height: member.height, boxShadow: outline,
    }} />)}
    {!hideHandles && handles.filter(h => onResize || edges || (h.x !== 0.5 && h.y !== 0.5)).map(h => {
      const position: React.CSSProperties = {
        position: 'absolute', left: `${h.x * 100}%`, top: `${h.y * 100}%`,
        transform: `translate(-50%, -50%) scale(${1 / zoom})`,
      };
      // Leave the centre of a small glyph available for dragging, even zoomed out.
      const hitSize = Math.min(16, Math.max(2, Math.min(rect.width, rect.height) * zoom / 3));
      const markerSize = Math.min(7, hitSize);
      const marker: React.CSSProperties = { width: markerSize, height: markerSize, border: '1px solid #2563eb', background: 'white' };
      if (!gesture) return <span key={h.name} aria-label={t('{0} selection corner', t(h.name)).replace(/^./, c => c.toUpperCase())}
        style={{ ...position, ...marker, pointerEvents: 'auto' }} onPointerDown={e => e.stopPropagation()} />;
      return <button key={h.name} type="button" tabIndex={-1} aria-label={t(onResize ? 'Resize from {0}' : 'Scale from {0}', t(h.name))}
        style={{ ...position, width: hitSize, height: hitSize, cursor: h.cursor, touchAction: 'none', pointerEvents: 'auto', display: 'grid', placeItems: 'center' }}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0 || !box.current || !shield.current) return;
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.focus({ preventScroll: true });
          cancelDrag.current?.();
          const events = new AbortController();
          const options = { signal: events.signal, capture: true };
          const pointer = e.pointerId;
          const surface = shield.current;
          surface.style.cursor = h.cursor;
          surface.style.display = 'block';
          // The frame can receive the first move before Chrome presents the shield.
          // Its forwarded events and native host events both reach this window.
          const finish = (release?: PointerEvent) => {
            events.abort();
            cancelDrag.current = null;
            surface.style.display = 'none';
            if (release) {
              gesture.move(release, h);
            }
            gesture.end(Boolean(release));
          };
          cancelDrag.current = () => finish();
          gesture.start(e.nativeEvent, h, box.current.getBoundingClientRect());
          window.addEventListener('pointermove', event => {
            if (event.pointerId === pointer && event.buttons) {
              gesture.move(event, h);
            }
          }, options);
          window.addEventListener('pointerup', event => {
            if (event.pointerId === pointer) {
              finish(event);
            }
          }, options);
          window.addEventListener('pointercancel', event => {
            if (event.pointerId === pointer) {
              finish();
            }
          }, options);
          window.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopImmediatePropagation();
              finish();
            }
          }, options);
          window.addEventListener('blur', () => {
            if (!document.hasFocus()) {
              finish();
            }
          }, options);
        }}
        onClick={e => e.stopPropagation()}>
        <span aria-hidden style={{ ...marker, pointerEvents: 'none' }} />
      </button>;
    })}
  </div>
    {gesture && createPortal(<div ref={shield} aria-hidden
      style={{ display: 'none', position: 'fixed', inset: 0, zIndex: 1000, touchAction: 'none' }}
      onClick={e => e.stopPropagation()}
    />, document.body)}
  </>;
}

type Drag = {
  pointer: number;
  startX: number;
  startY: number;
  axisX: number;
  axisY: number;
  percent: number;
  offset: ScaleOffset;
};

/** Handles live with the transformed selection. The percentage editor stays in screen space. */
export function ElementScaleControl({ rect, memberRects, zoom, onScale, onClose, onElementMenu }: {
  rect: ElementRect;
  memberRects?: ElementRect[];
  zoom: number;
  onScale: (percent: number, phase: 'preview' | 'commit' | 'cancel', offset: ScaleOffset) => void;
  onClose: () => void;
  onElementMenu?: (x: number, y: number) => void;
}) {
  const [draft, setDraft] = useState('100%');
  const value = /^\s*\d+(\.\d+)?\s*%?\s*$/.test(draft) ? parseFloat(draft) : NaN;
  const valid = Number.isFinite(value) && value >= 1 && value <= 1000;
  const current = useRef({ percent: 100, offset: { x: 0, y: 0 } });
  const drag = useRef<Drag | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const preview = (percent: number, offset: ScaleOffset) => {
    current.current = { percent, offset };
    onScale(percent, 'preview', offset);
  };
  const finish = (commit: boolean) => {
    if (commit && !valid) return;
    drag.current = null;
    onScale(commit ? value : 100, commit ? 'commit' : 'cancel', current.current.offset);
    onClose();
  };
  return <>
    <ElementSelectionBounds rect={rect} memberRects={memberRects} zoom={zoom} edges onElementMenu={onElementMenu} drag={{
      start: (e, h, bounds) => {
        drag.current = { pointer: e.pointerId, startX: e.clientX, startY: e.clientY, axisX: bounds.width * (2 * h.x - 1), axisY: bounds.height * (2 * h.y - 1), ...current.current };
        input.current?.focus({ preventScroll: true });
      },
      move: (e, h) => {
        const d = drag.current;
        if (!d || d.pointer !== e.pointerId) return;
        const lengthSq = d.axisX ** 2 + d.axisY ** 2;
        if (lengthSq < 1) return;
        const projection = ((e.clientX - d.startX) * d.axisX + (e.clientY - d.startY) * d.axisY) / lengthSq;
        const percent = Math.min(1000, Math.max(1, Math.round(d.percent * (1 + projection) * 10) / 10));
        const delta = (d.percent - percent) / 100;
        preview(percent, { x: d.offset.x + (1 - h.x) * delta, y: d.offset.y + (1 - h.y) * delta });
        setDraft(`${percent}%`);
      },
      end: () => { drag.current = null; },
    }} />
    <ScreenOverlay anchorStyle={{ left: rect.left + rect.width / 2, top: rect.top }} onClose={() => finish(false)}>
      <div role="dialog" aria-label={t("Scale")} className="canvas-selection-toolbar flex items-center gap-2 bg-white border border-[#141413]/10 rounded-xl shadow-lg px-1.5 py-1 whitespace-nowrap" onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      }}>
        <label htmlFor="element-scale" className="text-xs font-medium">{t("Scale")}</label>
        <input ref={input} id="element-scale" aria-label={t("Scale percentage")} autoFocus value={draft} onFocus={e => e.target.select()} onChange={e => {
          const next = e.target.value;
          setDraft(next);
          const n = parseFloat(next);
          if (/^\s*\d+(\.\d+)?\s*%?\s*$/.test(next) && n >= 1 && n <= 1000) preview(n, current.current.offset);
        }} aria-invalid={!valid} title={t("Type a percentage, or drag a handle. Enter keeps it, Escape cancels.")} className="w-20 h-7 px-2 rounded-md border border-[#141413]/15 text-xs outline-none focus:border-[#2563EB]" />
        <button title={t("Done (Enter)")} aria-label={t("Done (Enter)")} disabled={!valid} onClick={() => finish(true)} className="w-7 h-7 rounded-md hover:bg-[#F3F2EC] disabled:opacity-40"><Check className="w-4 h-4 mx-auto" /></button>
        <button title={t("Cancel (Esc)")} aria-label={t("Cancel (Esc)")} onClick={() => finish(false)} className="w-7 h-7 rounded-md hover:bg-[#F3F2EC]"><X className="w-4 h-4 mx-auto" /></button>
      </div>
    </ScreenOverlay>
  </>;
}
