import { t } from '../i18n';
import type { ArtboardItem, DesignProject } from '../types/design';
import { detachedDocument, nextBoardPosition, serializeDocument } from './designActions';
import { makeUniqueArtboardFileName } from './pageHelpers';

export function parseGrid(text: string): string[][] {
  const delimiter = text.includes('\t') ? '\t' : ',';
  const rows = [['']];
  let quoted = false;
  for (let i = 0; i < text.length; ++i) {
    const value = text[i], row = rows[rows.length - 1];
    if (value === '"' && (quoted || row.at(-1) === '')) {
      if (quoted && text[i + 1] === '"') { row[row.length - 1] += '"'; ++i; }
      else quoted = !quoted;
    } else if (!quoted && value === delimiter) row.push('');
    else if (!quoted && (value === '\r' || value === '\n')) {
      if (value === '\r' && text[i + 1] === '\n') ++i;
      if (i < text.length - 1) rows.push(['']);
    } else row[row.length - 1] += value;
    if (rows.length > 200 || row.length > 30) return [];
  }
  if (quoted) return [];
  const width = Math.max(...rows.map(r => r.length));
  return rows.map(row => [...row, ...Array(width - row.length).fill('')]);
}

export function gridText(rows: string[][], delim = '\t') {
  return rows.map(row => row.map(value => (row.length === 1 && !value) || /[,\t"\r\n]/.test(value)
    ? '"' + value.replace(/"/g, '""') + '"' : value).join(delim)).join('\n');
}

export function readTable(board?: ArtboardItem) {
  if (!board || !board.html.includes('data-dc-table')) return;
  const table = detachedDocument(board.html).querySelector<HTMLTableElement>('table[data-dc-table]');
  if (table?.rows.length) return gridText(Array.from(table.rows, row => Array.from(row.cells, cell => cell.textContent ?? '')));
}

export function tableBoard(project: DesignProject, rows: string[][], existing?: ArtboardItem): ArtboardItem {
  const markup = '<!doctype html><html><head><style>body{margin:0;padding:24px;font:15px system-ui;color:#202327;background:#fff}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;padding:10px 14px;line-height:22px;border:1px solid #dae0e6}th{background:#edf2f7}</style></head><body><table data-dc-table="true"></table></body></html>';
  const original = existing?.html ?? markup;
  const doc = detachedDocument(original);
  const table = doc.querySelector<HTMLTableElement>('table[data-dc-table]')!;
  while (table.rows.length > rows.length) table.deleteRow(-1);
  rows.forEach((values, i) => {
    const row = table.rows[i] ?? table.insertRow();
    while (row.cells.length > values.length) row.deleteCell(-1);
    values.forEach((value, j) => {
      let cell = row.cells[j];
      if (!cell) {
        cell = doc.createElement(i ? 'td' : 'th');
        row.append(cell);
      }
      if (cell.textContent !== value) cell.textContent = value;
    });
  });
  const html = serializeDocument(doc, original);
  const width = Math.min(12000, 48 + rows[0].length * 180);
  const lines = rows.reduce((n,row) => n + Math.max(...row.map(v => Math.ceil(v.length / 10)), 1), 0);
  const height = Math.min(16000, 52 + rows.length * 22 + lines * 22);
  const base = existing ?? { ...nextBoardPosition(project), id: crypto.randomUUID(), title: t('Table'), sectionId: '',
    fileName: project.artboards.some(b => b.fileName === 'table.html') ? makeUniqueArtboardFileName(project, 'table.html') : 'table.html',
    originalHtml: html, kind: 'fixed' as const, tweaks: {} };
  return { ...base, width, height, html, lineCount: html.split('\n').length };
}
