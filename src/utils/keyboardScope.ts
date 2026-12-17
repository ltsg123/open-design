import type { CommandFocus } from '../components/CanvasCommands';

export function focusContext(inner: boolean, selected: boolean): CommandFocus {
  const active = document.activeElement;
  if (active?.matches('input,textarea,[contenteditable=true]')) return 'input';
  if (active?.closest('[data-layer-focus]')) return 'layers';
  return inner ? 'frame' : selected ? 'object' : 'canvas';
}

export function cycleFocus(reverse: boolean) {
  const toolbar = document.querySelector<HTMLElement>('[data-canvas-toolbar]');
  const aside = document.querySelector<HTMLElement>('aside');
  const active = document.activeElement;
  const canvas = document.querySelector<HTMLElement>('.canvas-viewport, [data-single-stage]');
  const stops = [
    { root: canvas, dest: canvas },
    { root: toolbar, dest: toolbar?.querySelector<HTMLElement>('button:not(:disabled)') },
    { root: aside, dest: aside?.querySelector<HTMLElement>('[data-layer-focus][aria-selected=true]') ??
      aside?.querySelector<HTMLElement>('[data-layer-focus]') ?? aside?.querySelector<HTMLElement>('button:not(:disabled)') },
    { root: document.querySelector('header'), dest: document.querySelector<HTMLElement>('header button') },
  ].filter(s => s.dest && s.dest.getClientRects().length);
  if (!stops.length) return;
  const index = stops.findIndex(s => s.root?.contains(active));
  const next = (Math.max(index,0) + (reverse ? -1 : 1) + stops.length) % stops.length;
  stops[next].dest?.focus({ preventScroll: true });
}
