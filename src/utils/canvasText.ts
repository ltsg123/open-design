import type { CanvasHeadingItem, StickyNoteItem } from '../types/design';

export const canvasTextPresets = { sm: 14, md: 24, lg: 40, xl: 72, huge: 120 } as const;

export function canvasTextSize(heading: CanvasHeadingItem): number {
  if (heading.customSize !== undefined && Number.isFinite(heading.customSize) && heading.customSize > 0) {
    return heading.customSize;
  }
  if (heading.kind === 'text') return canvasTextPresets[heading.size ?? 'md'];
  return heading.size === 'sm' ? 26 : heading.size === 'md' ? 38 : 52;
}

export function stickyTextSize(note: StickyNoteItem): number {
  if (note.customSize !== undefined && Number.isFinite(note.customSize) && note.customSize > 0) {
    return note.customSize;
  }
  return note.fontSize === 'large' ? 24 : note.fontSize === 'medium' ? 21 : 18;
}
