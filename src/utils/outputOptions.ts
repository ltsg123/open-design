import type { ArtboardItem } from '../types/design';

export type PdfPaper = 'a4' | 'letter' | 'artboard';
export type CropOptions = { format: 'png' | 'jpeg'; scale: 0.5 | 1 | 2 | 4; background: string };
export interface PreviewTools {
  svg: (board: ArtboardItem, selector?: string) => Promise<string>;
  pages: (board: ArtboardItem, paper: PdfPaper) => Promise<number>;
  crop: (board: ArtboardItem, selector: string, options: CropOptions, save: boolean) => Promise<string>;
}
/** Non-ID paths from selectorOf() start one level below the artboard body. */
export function exportSelectionSelector(selectors: string[]): string {
  return selectors.map(selector => selector.startsWith('#') ? selector : 'body > ' + selector).join(',');
}

export function paperSize(paper: PdfPaper, board: {width: number; height: number}) {
  if (paper === 'artboard') return [board.width / 96, board.height / 96];
  return paper === 'letter' ? [8.5, 11] : [210 / 25.4, 297 / 25.4];
}
