import { t } from '../i18n';
import React, { createContext, useContext, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

type OverlayParent = { family: string; path: string; reposition: Set<() => void> };
const OverlayFamily = createContext<OverlayParent | null>(null);

/** Only a zero-size anchor lives in the canvas world. Chrome is painted in screen pixels. */
export const ScreenOverlay: React.FC<{
  anchorStyle: React.CSSProperties;
  placement?: 'above' | 'below' | 'bottom';
  align?: 'start' | 'center' | 'end';
  gap?: number;
  rightInset?: number;
  width?: number;
  className?: string;
  onClose?: () => void;
  children: React.ReactNode;
}> = ({ anchorStyle, placement = 'above', align = 'center', gap = 10, rightInset = 0, width, className = '', onClose, children }) => {
  const parent = useContext(OverlayFamily);
  const id = useId();
  const layer = useRef<OverlayParent>({ family: parent?.family || id, path: parent ? `${parent.path} ${id}` : id, reposition: new Set() }).current;
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const placedRef = useRef(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const measure = () => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const a = anchor.getBoundingClientRect();
    const boundary = anchor.closest('.canvas-viewport, .design-canvas-shell')?.getBoundingClientRect();
    const left = Math.max(8, (boundary?.left ?? 0) + 8);
    const right = Math.min(window.innerWidth - 8, (boundary?.right ?? window.innerWidth) - rightInset - 8);
    const isCanvas = Boolean(anchor.closest('.canvas-viewport'));
    const top = Math.max(8, (boundary?.top ?? 0) + (isCanvas ? 64 : 8));
    const bottom = Math.min(window.innerHeight - 8, (boundary?.bottom ?? window.innerHeight) - 8);
    panel.style.maxWidth = `${Math.max(0, right - left)}px`;
    panel.style.maxHeight = `${Math.max(0, bottom - top)}px`;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    let x = a.left - (align === 'center' ? width / 2 : align === 'end' ? width : 0);
    let y = placement === 'above' ? a.top - height - gap : a.bottom + gap;
    if (placement === 'above' && y < top && a.bottom + gap + height <= bottom) y = a.bottom + gap;
    if (placement === 'below' && y + height > bottom && a.top - gap - height >= top) y = a.top - gap - height;
    if (placement === 'bottom') {
      // Keep collective actions stationary while the user adds neighbours to a selection.
      x = (left + right - width) / 2;
      y = bottom - height - gap;
    }
    x = Math.max(left, Math.min(right - width, x));
    y = Math.max(top, Math.min(bottom - height, y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const pixelRatio = window.devicePixelRatio || 1;
    panel.style.left = `${Math.round(x * pixelRatio) / pixelRatio}px`;
    panel.style.top = `${Math.round(y * pixelRatio) / pixelRatio}px`;
    panel.style.visibility = 'visible';
    if (!placedRef.current) {
      placedRef.current = true;
      panel.querySelector<HTMLButtonElement>('[role="menu"] button:not(:disabled)')?.focus({ preventScroll: true });
    }
    // Parent moves first, then its nested popovers; no React state or layout feedback loop.
    layer.reposition.forEach((reposition) => reposition());
  };
  const measureRef = useRef(measure);
  measureRef.current = measure;

  // Commit the camera and each overlay's final coordinates together, before the browser paints.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const reposition = () => measureRef.current();
    parent?.reposition.add(reposition);
    const observer = new ResizeObserver(reposition);
    if (panelRef.current) observer.observe(panelRef.current);
    const shell = anchorRef.current?.closest('.design-canvas-shell');
    if (shell) observer.observe(shell);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    const outside = (e: PointerEvent) => {
      const target = e.target as Element;
      const inSubtree = target.closest?.('[data-overlay-path]')?.getAttribute('data-overlay-path')?.split(' ').includes(id);
      const inTrigger = anchorStyle.position !== 'fixed' && anchorRef.current?.parentElement?.contains(target);
      if (!inSubtree && !inTrigger) closeRef.current?.();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !closeRef.current || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      if (document.querySelector('dialog[open], [data-export-picker]') ||
          (e.target instanceof Element && e.target.matches('[data-canvas-rename]'))) return;
      const familyLayers = Array.from(document.querySelectorAll<HTMLElement>('[data-overlay-family]')).filter((el) => el.getAttribute('data-overlay-family') === layer.family);
      if (familyLayers.at(-1) !== panelRef.current) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeRef.current();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      parent?.reposition.delete(reposition);
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [layer, parent]);

  return <>
    <span ref={anchorRef} aria-hidden style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none', ...anchorStyle }} />
    {createPortal(<OverlayFamily.Provider value={layer}><div
      ref={panelRef}
      data-overlay-family={layer.family}
      data-canvas-popup={onClose ? '' : undefined}
      data-overlay-path={layer.path}
      className={`canvas-screen-overlay ${className}`}
      style={{ position: 'fixed', width: width ?? 'max-content', zIndex: 60, visibility: 'hidden' }}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >{children}</div></OverlayFamily.Provider>, document.body)}
  </>;
};

export type MenuEntry = { separator: true } | {
  label: string;
  shortcut?: string;
  description?: string;
  disabled?: boolean;
  checked?: boolean;
  danger?: boolean;
  onSelect: () => void;
};

export const MenuSurface: React.FC<{ items: MenuEntry[]; onClose: () => void; label?: string; inline?: boolean }> = ({ items, onClose, label = t("Actions"), inline = false }) => {
  const ref = useRef<HTMLDivElement>(null);
  return <div ref={ref} role="menu" aria-label={label} className={`canvas-menu studio-scroll${inline ? ' canvas-menu-inline' : ''}`} onKeyDown={(e) => {
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: number | undefined;
    if (e.key === 'ArrowDown') next = (index + 1) % buttons.length;
    if (e.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = buttons.length - 1;
    if (next !== undefined) { e.preventDefault(); e.stopPropagation(); buttons[next]?.focus(); }
    if (e.key === 'Tab') onClose();
  }}>
    {items.map((item, i) => 'separator' in item ? <div key={i} role="separator" className="canvas-menu-separator" /> : <button
      key={item.description || item.label} role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={item.checked} disabled={item.disabled} data-danger={item.danger || undefined}
      onClick={() => { item.onSelect(); onClose(); }}
    ><span>{item.label}{item.description && <small className="canvas-menu-description">{item.description}</small>}</span>{(item.checked || item.shortcut) && <span aria-hidden className="canvas-menu-shortcut">{item.checked && '✓ '}{item.shortcut}</span>}</button>)}
  </div>;
};
