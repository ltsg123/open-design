import { strToU8, zipSync } from 'fflate';
import type { ArtboardItem, DesignProject } from '../types/design';
import { getProjectPages } from './pageHelpers';

export function exportBaseName(name: string): string {
  const leaf = name.split(/[/\\]/).pop() || 'artboard';
  const stem = leaf.replace(/\.(html?|png|jpe?g|pdf|svg|zip)$/i, '').replace(/[\u0000-\u001f\u007f:*?"<>|]/g, '-')
    .replace(/^\.+|[.\s]+$/g, '').trim();
  // 60 Unicode code points fit within a 255-byte directory entry, including suffixes.
  return Array.from(stem || 'artboard').slice(0, 60).join('');
}

export function projectArchive(project: DesignProject) {
  const files: Record<string, Uint8Array> = { 'project.json': strToU8(JSON.stringify(project, null, 2)) };
  getProjectPages(project).forEach((page, index) => page.artboards.forEach((board, i) => {
    files[`pages/${index + 1}-${exportBaseName(page.name)}/${i + 1}-${exportBaseName(board.fileName)}.html`] = strToU8(board.html);
  }));
  return zipSync(files);
}

/** A delivery contains exactly the selected, visible HTML sources. Never
 * serialize the project, original versions, or canvas annotations here. */
export function deliveryArchive(boards: ArtboardItem[]) {
  const files: Record<string, Uint8Array> = {};
  const visible = boards.filter(b => !b.hidden).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const [index, board] of visible.entries()) {
    const path = `${String(index + 1).padStart(2, '0')}-${exportBaseName(board.fileName)}.html`;
    files[path] = strToU8(board.html);
  }
  return zipSync(files);
}

/** Use canvas reading order for both page exports and a checked subset. */
export async function renderBoardFiles(
  boards: ArtboardItem[],
  format: 'pdf' | 'png',
  render: (board: ArtboardItem) => Promise<Uint8Array>,
  archivePng: boolean,
): Promise<Uint8Array> {
  const ordered = [...boards].sort((a, b) => a.y - b.y || a.x - b.x);
  if (ordered.length === 1 && !archivePng) return render(ordered[0]);
  const files: Record<string, Uint8Array> = {};
  const PDFDocument = format === 'pdf' ? (await import('pdf-lib')).PDFDocument : null;
  const pdf = PDFDocument && await PDFDocument.create();
  for (const [i, board] of ordered.entries()) {
    const bytes = await render(board);
    if (pdf && PDFDocument) {
      const source = await PDFDocument.load(bytes);
      for (const page of await pdf.copyPages(source, source.getPageIndices())) pdf.addPage(page);
    } else {
      files[`${String(i + 1).padStart(2, '0')}-${exportBaseName(board.fileName)}.png`] = bytes;
    }
  }
  return pdf ? pdf.save() : zipSync(files);
}
